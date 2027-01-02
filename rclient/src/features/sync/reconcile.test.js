import {
  groupEpubRowsByEntry,
  lastUpdatedOf,
  reconcileBooks,
  reconcileEpubEntries,
  stripDeletedEpubData,
  verifyBooksSnapshot,
} from "./reconcile";

const book = (id, lastUpdated, extra = {}) => ({
  _id: id,
  shelf: "books",
  _lastUpdated: lastUpdated,
  ...extra,
});

const snapshotOf = (entries, { complete = true, count = null } = {}) => ({
  shelves: entries.reduce((shelves, entry) => {
    const shelf = entry.shelf ?? "books";
    shelves[shelf] = shelves[shelf] ?? [];
    shelves[shelf].push(entry);
    return shelves;
  }, {}),
  snapshot: {
    complete,
    count: count ?? entries.length,
  },
});

describe("lastUpdatedOf", () => {
  test("reads missing or non-numeric timestamps as 0", () => {
    expect(lastUpdatedOf({ _lastUpdated: 5 })).toBe(5);
    expect(lastUpdatedOf({})).toBe(0);
    expect(lastUpdatedOf({ _lastUpdated: "5" })).toBe(0);
    expect(lastUpdatedOf(null)).toBe(0);
  });
});

describe("verifyBooksSnapshot", () => {
  test("accepts a snapshot the server verified and the client can recount", () => {
    const verification = verifyBooksSnapshot(
      snapshotOf([book("a", 1), book("b", 2)])
    );
    expect(verification.verified).toBe(true);
    expect(verification.remoteBooks.get("a")._lastUpdated).toBe(1);
    expect(verification.remoteBooks.get("b")._lastUpdated).toBe(2);
  });

  test("rejects a snapshot without the server's completeness marker", () => {
    const verification = verifyBooksSnapshot({
      shelves: { books: [book("a", 1)] },
    });
    expect(verification.verified).toBe(false);
    expect(verification.reason).toMatch(/complete/i);
  });

  test("rejects a snapshot whose count does not match the listed entries", () => {
    const verification = verifyBooksSnapshot(
      snapshotOf([book("a", 1)], { count: 5 })
    );
    expect(verification.verified).toBe(false);
    expect(verification.reason).toMatch(/count mismatch/);
  });
});

describe("reconcileBooks", () => {
  test("empty cloud snapshot never deletes local books; local books are pushed", () => {
    const localBooks = [book("a", 100), book("b", 200)];
    const { applyLocally, pushToCloud } = reconcileBooks({
      localBooks,
      remoteBooks: new Map(),
    });
    expect(applyLocally).toEqual([]);
    expect(pushToCloud.map((entry) => entry._id)).toEqual(["a", "b"]);
  });

  test("absence from a partial snapshot pushes the local entry instead of deleting it", () => {
    const localBooks = [book("local-only", 100), book("shared", 50)];
    const remoteBooks = new Map([["shared", book("shared", 50)]]);
    const { applyLocally, pushToCloud } = reconcileBooks({
      localBooks,
      remoteBooks,
    });
    expect(applyLocally).toEqual([]);
    expect(pushToCloud.map((entry) => entry._id)).toEqual(["local-only"]);
  });

  test("a newer local book overwrites a stale cloud record on push", () => {
    const remoteBooks = new Map([["a", book("a", 100, { title: "old" })]]);
    const { applyLocally, pushToCloud } = reconcileBooks({
      localBooks: [book("a", 200, { title: "new" })],
      remoteBooks,
    });
    expect(applyLocally).toEqual([]);
    expect(pushToCloud).toHaveLength(1);
    expect(pushToCloud[0].title).toBe("new");
  });

  test("a newer cloud record replaces the local copy", () => {
    const remoteBooks = new Map([
      ["a", book("a", 200, { title: "new" })],
    ]);
    const { applyLocally, pushToCloud } = reconcileBooks({
      localBooks: [book("a", 100, { title: "old" })],
      remoteBooks,
    });
    expect(pushToCloud).toEqual([]);
    expect(applyLocally).toEqual([{ type: "upsert", book: remoteBooks.get("a") }]);
  });

  test("a tombstone deletes the local book when it is not newer than the delete", () => {
    const remoteBooks = new Map([["a", book("a", 200, { deleted: true })]]);
    const { applyLocally, pushToCloud } = reconcileBooks({
      localBooks: [book("a", 100)],
      remoteBooks,
    });
    expect(pushToCloud).toEqual([]);
    expect(applyLocally).toHaveLength(1);
    expect(applyLocally[0].type).toBe("delete");
    expect(applyLocally[0].book._id).toBe("a");
  });

  test("a local book newer than its tombstone resurrects it through push", () => {
    const remoteBooks = new Map([["a", book("a", 100, { deleted: true })]]);
    const { applyLocally, pushToCloud } = reconcileBooks({
      localBooks: [book("a", 200)],
      remoteBooks,
    });
    expect(applyLocally).toEqual([]);
    expect(pushToCloud.map((entry) => entry._id)).toEqual(["a"]);
  });

  test("cloud-only live books are added locally; tombstones for unknown books do nothing", () => {
    const remoteBooks = new Map([
      ["new-book", book("new-book", 100)],
      ["gone-elsewhere", book("gone-elsewhere", 50, { deleted: true })],
    ]);
    const { applyLocally, pushToCloud } = reconcileBooks({
      localBooks: [],
      remoteBooks,
    });
    expect(pushToCloud).toEqual([]);
    expect(applyLocally).toEqual([
      { type: "upsert", book: remoteBooks.get("new-book") },
    ]);
  });

  test("equal timestamps leave the entry alone in both directions", () => {
    const remoteBooks = new Map([["a", book("a", 100, { title: "same" })]]);
    const { applyLocally, pushToCloud } = reconcileBooks({
      localBooks: [book("a", 100, { title: "same" })],
      remoteBooks,
    });
    expect(applyLocally).toEqual([]);
    expect(pushToCloud).toEqual([]);
  });
});

describe("groupEpubRowsByEntry", () => {
  test("groups dot-notation rows by entry and keeps the newest timestamp", () => {
    const entries = groupEpubRowsByEntry([
      { key: "abc.memos.m1", entryId: "abc", _lastUpdated: 100 },
      { key: "abc._lastUpdated", entryId: "abc", _lastUpdated: 300 },
      { key: "abc.memos.m2", entryId: "abc", _lastUpdated: 200 },
      { key: "epubGlobalFormatting", _lastUpdated: 50 },
    ]);
    expect(entries.get("abc").lastUpdated).toBe(300);
    expect(entries.get("abc").rows).toHaveLength(3);
    expect(entries.get("epubGlobalFormatting").lastUpdated).toBe(50);
  });
});

describe("stripDeletedEpubData", () => {
  test("drops tombstoned sub-objects and keeps the rest", () => {
    const stripped = stripDeletedEpubData({
      key: "abc",
      _lastUpdated: 200,
      memos: {
        m1: { text: "keep" },
        m2: { deleted: true, _lastUpdated: 200 },
      },
      notes: {
        n1: { deleted: true, _lastUpdated: 200 },
      },
    });
    expect(stripped.memos).toEqual({ m1: { text: "keep" } });
    expect(stripped.notes).toEqual({});
    expect(stripped._lastUpdated).toBe(200);
  });

  test("drops a tombstoned top-level container entirely", () => {
    const stripped = stripDeletedEpubData({
      key: "abc",
      progress: { deleted: true, _lastUpdated: 100 },
    });
    expect(stripped.progress).toBeUndefined();
  });
});

describe("reconcileEpubEntries", () => {
  test("absence from the cloud never deletes local epub entries; they are pushed", () => {
    const localEntries = new Map([
      ["abc", { rows: [], lastUpdated: 100 }],
    ]);
    const { applyLocally, pushKeys } = reconcileEpubEntries({
      localEntries,
      remoteEntries: new Map(),
    });
    expect(applyLocally).toEqual([]);
    expect(pushKeys).toEqual(["abc"]);
  });

  test("a remote tombstone deletes the local entry when it is not newer", () => {
    const localEntries = new Map([
      ["abc", { rows: [], lastUpdated: 100 }],
    ]);
    const remoteEntries = new Map([
      ["abc", { key: "abc", deleted: true, _lastUpdated: 200 }],
    ]);
    const { applyLocally, pushKeys } = reconcileEpubEntries({
      localEntries,
      remoteEntries,
    });
    expect(pushKeys).toEqual([]);
    expect(applyLocally).toEqual([{ type: "tombstone", key: "abc" }]);
  });

  test("a local entry newer than its tombstone is pushed back", () => {
    const localEntries = new Map([
      ["abc", { rows: [], lastUpdated: 300 }],
    ]);
    const remoteEntries = new Map([
      ["abc", { key: "abc", deleted: true, _lastUpdated: 200 }],
    ]);
    const { applyLocally, pushKeys } = reconcileEpubEntries({
      localEntries,
      remoteEntries,
    });
    expect(applyLocally).toEqual([]);
    expect(pushKeys).toEqual(["abc"]);
  });

  test("a newer remote entry is merged with deleted paths stripped", () => {
    const localEntries = new Map([
      ["abc", { rows: [], lastUpdated: 100 }],
    ]);
    const remoteEntries = new Map([
      [
        "abc",
        {
          key: "abc",
          _lastUpdated: 200,
          memos: { m1: { text: "keep" }, m2: { deleted: true } },
        },
      ],
    ]);
    const { applyLocally, pushKeys } = reconcileEpubEntries({
      localEntries,
      remoteEntries,
    });
    expect(pushKeys).toEqual([]);
    expect(applyLocally).toHaveLength(1);
    expect(applyLocally[0].type).toBe("merge");
    expect(applyLocally[0].entry.memos).toEqual({ m1: { text: "keep" } });
  });

  test("skipKeys keeps local-only entries out of the reconciliation", () => {
    const localEntries = new Map([
      ["epubGlobalDisplayOptions", { rows: [], lastUpdated: 999 }],
    ]);
    const { applyLocally, pushKeys } = reconcileEpubEntries({
      localEntries,
      remoteEntries: new Map(),
      skipKeys: new Set(["epubGlobalDisplayOptions"]),
    });
    expect(applyLocally).toEqual([]);
    expect(pushKeys).toEqual([]);
  });

  test("remote-only live entries are merged; remote tombstones without local entries do nothing", () => {
    const remoteEntries = new Map([
      ["new-entry", { key: "new-entry", _lastUpdated: 100 }],
      ["gone-elsewhere", { key: "gone-elsewhere", deleted: true, _lastUpdated: 50 }],
    ]);
    const { applyLocally, pushKeys } = reconcileEpubEntries({
      localEntries: new Map(),
      remoteEntries,
    });
    expect(pushKeys).toEqual([]);
    expect(applyLocally).toEqual([
      { type: "merge", key: "new-entry", entry: remoteEntries.get("new-entry") },
    ]);
  });
});