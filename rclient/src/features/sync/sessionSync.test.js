import { runSessionSync } from "./sessionSync";

const book = (id, lastUpdated, extra = {}) => ({
  _id: id,
  shelf: "books",
  _lastUpdated: lastUpdated,
  ...extra,
});

const snapshotResponse = (entries, { complete = true, count = null } = {}) => ({
  data: {
    response: {
      shelves: entries.reduce((shelves, entry) => {
        const shelf = entry.shelf ?? "books";
        shelves[shelf] = shelves[shelf] ?? [];
        shelves[shelf].push(entry);
        return shelves;
      }, {}),
      snapshot: { complete, count: count ?? entries.length },
    },
  },
});

const pushResponse = ({ stale = 0, errors = [] } = {}) => ({
  data: { results: { stale, errors } },
});

const createDeps = (overrides = {}) => {
  const calls = {
    deletedBooks: [],
    setBooks: [],
    pushedBooks: [],
    markedSynced: [],
    alerts: [],
    finishedTracks: [],
    trimFiles: 0,
    drive: [],
  };
  const deps = {
    now: () => 12345,
    addAlert: (message, severity) => calls.alerts.push({ message, severity }),
    onTrackFinished: (name) => calls.finishedTracks.push(name),
    markSynced: (value) => {
      calls.markedSynced.push(value);
      return Promise.resolve();
    },
    fetchBookSnapshot: () => Promise.resolve(snapshotResponse([])),
    getAllBooks: () => Promise.resolve([]),
    setBook: (entry) => {
      calls.setBooks.push(entry);
      return Promise.resolve();
    },
    deleteBook: (entry) => {
      calls.deletedBooks.push(entry);
      return Promise.resolve();
    },
    pushBooks: (entries) => {
      calls.pushedBooks.push(entries);
      return Promise.resolve(pushResponse());
    },
    syncEpubData: () => Promise.resolve(),
    isDriveWritesEnabled: () => false,
    listDriveFiles: () => {
      calls.drive.push("list");
      return Promise.resolve({ data: { list: { files: [] } } });
    },
    trimFiles: () => {
      calls.trimFiles += 1;
      return Promise.resolve();
    },
    trimDriveFiles: (map) => {
      calls.drive.push("trimDrive");
      return Promise.resolve(new Map(map));
    },
    getAllFiles: () => Promise.resolve([]),
    sendOneToDrive: (file) => {
      calls.drive.push(["send", file._id]);
      return Promise.resolve();
    },
    getOneFromDrive: (driveFileId, fileId) => {
      calls.drive.push(["get", driveFileId, fileId]);
      return Promise.resolve();
    },
    ...overrides,
  };
  return { deps, calls };
};

describe("runSessionSync", () => {
  test("advances lastSynced only when every track fulfills", async () => {
    const { deps, calls } = createDeps();
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(true);
    expect(calls.markedSynced).toEqual([12345]);
    expect(calls.finishedTracks.sort()).toEqual(["books", "drive", "epub"]);
    expect(calls.alerts).toEqual([]);
  });

  test("a network error in one track surfaces as an alert and blocks lastSynced", async () => {
    const { deps, calls } = createDeps({
      fetchBookSnapshot: () => Promise.reject(new Error("network down")),
    });
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(false);
    expect(calls.markedSynced).toEqual([]);
    const failure = calls.alerts.find(
      (alert) => alert.severity === "error" && alert.message.includes("books")
    );
    expect(failure).toBeDefined();
    expect(failure.message).toContain("network down");
  });

  test("one failing track does not stop the other tracks (allSettled)", async () => {
    let epubRan = false;
    const { deps, calls } = createDeps({
      fetchBookSnapshot: () => Promise.reject(new Error("boom")),
      syncEpubData: () => {
        epubRan = true;
        return Promise.resolve();
      },
    });
    await runSessionSync(deps);
    expect(epubRan).toBe(true);
    expect(calls.alerts.filter((alert) => alert.severity === "error")).toHaveLength(1);
  });

  test("an unverified snapshot is rejected before any local write", async () => {
    const { deps, calls } = createDeps({
      fetchBookSnapshot: () =>
        Promise.resolve(snapshotResponse([book("a", 100)], { count: 9 })),
      getAllBooks: () => Promise.resolve([book("a", 100)]),
    });
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(false);
    expect(calls.setBooks).toEqual([]);
    expect(calls.deletedBooks).toEqual([]);
    expect(calls.markedSynced).toEqual([]);
  });

  test("absence from the cloud snapshot never deletes a local book", async () => {
    const { deps, calls } = createDeps({
      fetchBookSnapshot: () => Promise.resolve(snapshotResponse([])),
      getAllBooks: () => Promise.resolve([book("local-only", 100)]),
    });
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(true);
    expect(calls.deletedBooks).toEqual([]);
    expect(calls.pushedBooks.map((batch) => batch.map((b) => b._id))).toEqual([
      ["local-only"],
    ]);
  });

  test("a tombstone in the snapshot deletes the local book", async () => {
    const { deps, calls } = createDeps({
      fetchBookSnapshot: () =>
        Promise.resolve(
          snapshotResponse([book("a", 200, { deleted: true })])
        ),
      getAllBooks: () => Promise.resolve([book("a", 100)]),
    });
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(true);
    expect(calls.deletedBooks.map((entry) => entry._id)).toEqual(["a"]);
    expect(calls.pushedBooks).toEqual([]);
  });

  test("a stale push re-fetches the snapshot, re-reconciles, and still advances lastSynced", async () => {
    let snapshotFetches = 0;
    let pushAttempts = 0;
    const { deps, calls } = createDeps({
      fetchBookSnapshot: () => {
        snapshotFetches += 1;
        // First fetch: the cloud looks empty. Second fetch (after the stale
        // rejection): the cloud already holds this book, newer.
        return Promise.resolve(
          snapshotFetches === 1
            ? snapshotResponse([])
            : snapshotResponse([book("a", 500)])
        );
      },
      getAllBooks: () => Promise.resolve([book("a", 100)]),
      pushBooks: (entries) => {
        pushAttempts += 1;
        calls.pushedBooks.push(entries);
        return Promise.resolve(
          pushAttempts === 1 ? pushResponse({ stale: 1 }) : pushResponse()
        );
      },
    });
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(true);
    expect(snapshotFetches).toBe(2);
    expect(calls.markedSynced).toEqual([12345]);
    const conflictAlert = calls.alerts.find(
      (alert) => alert.severity === "info" && /conflict/i.test(alert.message)
    );
    expect(conflictAlert).toBeDefined();
  });

  test("a stale push that stays stale fails the track and blocks lastSynced", async () => {
    const { deps, calls } = createDeps({
      fetchBookSnapshot: () => Promise.resolve(snapshotResponse([])),
      getAllBooks: () => Promise.resolve([book("a", 100)]),
      pushBooks: () => Promise.resolve(pushResponse({ stale: 1 })),
    });
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(false);
    expect(calls.markedSynced).toEqual([]);
    const failure = calls.alerts.find(
      (alert) => alert.severity === "error" && /stale/i.test(alert.message)
    );
    expect(failure).toBeDefined();
  });

  test("per-entry push errors surface in the alert and block lastSynced", async () => {
    const { deps, calls } = createDeps({
      fetchBookSnapshot: () => Promise.resolve(snapshotResponse([])),
      getAllBooks: () => Promise.resolve([book("a", 100)]),
      pushBooks: () =>
        Promise.resolve(
          pushResponse({ errors: [{ entryId: "a", message: "bad entry" }] })
        ),
    });
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(false);
    expect(calls.markedSynced).toEqual([]);
    expect(
      calls.alerts.some(
        (alert) => alert.severity === "error" && /bad entry/.test(alert.message)
      )
    ).toBe(true);
  });

  test("drive sync is skipped when Google Drive writes are disabled", async () => {
    const { deps, calls } = createDeps({
      isDriveWritesEnabled: () => false,
    });
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(true);
    expect(calls.drive).toEqual([]);
    expect(calls.trimFiles).toBe(0);
  });

  test("a 409 from Drive (not signed in) informs without failing the session", async () => {
    const notSignedIn = Object.assign(new Error("conflict"), {
      response: { status: 409, data: { message: "Not signed in to Google" } },
    });
    const { deps, calls } = createDeps({
      isDriveWritesEnabled: () => true,
      listDriveFiles: () => Promise.reject(notSignedIn),
    });
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(true);
    expect(calls.markedSynced).toEqual([12345]);
    expect(
      calls.alerts.some(
        (alert) => alert.severity === "info" && /Google/i.test(alert.message)
      )
    ).toBe(true);
    expect(calls.trimFiles).toBe(0);
  });

  test("any other Drive failure fails the track", async () => {
    const { deps, calls } = createDeps({
      isDriveWritesEnabled: () => true,
      listDriveFiles: () => Promise.reject(new Error("drive exploded")),
    });
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(false);
    expect(calls.markedSynced).toEqual([]);
    expect(
      calls.alerts.some(
        (alert) => alert.severity === "error" && /drive exploded/.test(alert.message)
      )
    ).toBe(true);
  });

  test("Drive files without a boologId are skipped instead of crashing the track", async () => {
    const { deps, calls } = createDeps({
      isDriveWritesEnabled: () => true,
      listDriveFiles: () =>
        Promise.resolve({
          data: {
            list: {
              files: [
                { id: "foreign", appProperties: {} },
                { id: "orphan" },
                { id: "mine", appProperties: { boologId: "file-1" } },
              ],
            },
          },
        }),
      trimDriveFiles: (map) => {
        calls.drive.push("trimDrive");
        // The foreign files never made it into the map; only "mine" remains.
        expect([...map.keys()]).toEqual(["file-1"]);
        return Promise.resolve(new Map());
      },
      getAllFiles: () => Promise.resolve([{ _id: "file-2" }]),
    });
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(true);
    expect(calls.drive).toContain("trimDrive");
    expect(calls.drive).toContainEqual(["send", "file-2"]);
    expect(calls.trimFiles).toBe(1);
  });

  test("Drive files the cloud no longer references are fetched down", async () => {
    const { deps, calls } = createDeps({
      isDriveWritesEnabled: () => true,
      trimDriveFiles: () => Promise.resolve(new Map([["file-9", "drive-9"]])),
      getAllFiles: () => Promise.resolve([]),
    });
    const result = await runSessionSync(deps);
    expect(result.ok).toBe(true);
    expect(calls.drive).toContainEqual(["get", "drive-9", "file-9"]);
  });
});