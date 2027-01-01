// Sync reconciliation tests for the lists controller (ticket #118).
//
// No mongod is reachable in this environment, so the database module is
// replaced with an in-memory fake before the controller loads it (same
// require.cache injection pattern signupVerification.test.js uses for
// nodemailer). The fake implements the documented semantics of the query
// operators the controller relies on: _id equality, $exists, and $lte.
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const fakeState = { docs: new Map(), failFind: false };

const matchesMonotonicFilter = (doc, filter) => {
  if (doc === undefined || doc._id !== filter._id) {
    return false;
  }
  return filter.$or.some((clause) => {
    if (clause._lastUpdated?.$exists === false) {
      return doc._lastUpdated === undefined;
    }
    if (clause._lastUpdated?.$lte !== undefined) {
      return (
        typeof doc._lastUpdated === "number" &&
        doc._lastUpdated <= clause._lastUpdated.$lte
      );
    }
    return false;
  });
};

const fakeCollection = {
  bulkWrite: async (operations) => {
    let matchedCount = 0;
    let upsertedCount = 0;
    for (const operation of operations) {
      const { filter, update, upsert } = operation.updateOne;
      const existing = fakeState.docs.get(filter._id);
      if (matchesMonotonicFilter(existing, filter)) {
        fakeState.docs.set(filter._id, {
          ...existing,
          ...update.$set,
          ...update.$setOnInsert,
        });
        matchedCount += 1;
      } else if (upsert && existing === undefined) {
        fakeState.docs.set(filter._id, {
          _id: filter._id,
          ...update.$set,
          ...update.$setOnInsert,
        });
        upsertedCount += 1;
      }
    }
    return { matchedCount, upsertedCount };
  },
  find: (filter) => {
    if (fakeState.failFind) {
      throw new Error("snapshot scan failed");
    }
    const results = [...fakeState.docs.values()].filter(
      (doc) => doc._userId === filter._userId
    );
    return {
      [Symbol.asyncIterator]: async function* () {
        for (const doc of results) {
          yield { ...doc };
        }
      },
    };
  },
};

const databasePath = require.resolve("../mongo/database");
require.cache[databasePath] = {
  id: databasePath,
  filename: databasePath,
  loaded: true,
  exports: {
    getDatabase: async (name) => {
      assert.equal(name, "userLists");
      return { collection: () => fakeCollection };
    },
  },
};

const controller = require("../mongo/controller/lists.controller");

const USER_ID = "507f1f77bcf86cd799439011";

const createRes = () => {
  const res = {
    statusCode: null,
    payload: undefined,
    settled: false,
    resolveSettled() {},
    status(code) {
      res.statusCode = code;
      return res;
    },
    send(payload) {
      res.payload = payload;
      res.settled = true;
      res.resolveSettled();
      return res;
    },
  };
  res.settledPromise = new Promise((resolve) => {
    res.resolveSettled = resolve;
  });
  return res;
};

const withTimeout = (promise, label) =>
  Promise.race([
    promise,
    new Promise((_resolve, reject) =>
      setTimeout(() => reject(new Error(`timeout waiting for ${label}`)), 2000)
    ),
  ]);

const callPutMultiple = async (entries, userId = USER_ID) => {
  const req = { userId, body: { data: entries }, lastWritten: 999 };
  const res = createRes();
  controller.putMultiple(req, res);
  await withTimeout(res.settledPromise, "putMultiple response");
  return res;
};

const callGetAll = async (userId = USER_ID) => {
  const req = { userId, lastWritten: -1 };
  const res = createRes();
  controller.getAll(req, res);
  await withTimeout(res.settledPromise, "getAll response");
  return res;
};

beforeEach(() => {
  fakeState.docs.clear();
  fakeState.failFind = false;
});

test("putMultiple writes fresh entries owned by the caller", async () => {
  const res = await callPutMultiple([
    { shelf: "books", _id: "1700000000000_ab12", _lastUpdated: 100, title: "Dune" },
  ]);
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.results.stale, 0);
  assert.equal(res.payload.results.errors.length, 0);
  const stored = fakeState.docs.get(`${USER_ID}_1700000000000_ab12`);
  assert.ok(stored, "entry stored under the cloud id");
  assert.equal(stored._userId, USER_ID);
  assert.equal(stored._lastUpdated, 100);
  assert.equal(stored.deleted, false);
  assert.equal(stored.title, "Dune");
});

test("putMultiple rejects stale writes and leaves the stored record alone", async () => {
  await callPutMultiple([
    { shelf: "books", _id: "book1", _lastUpdated: 200, title: "fresh" },
  ]);
  const res = await callPutMultiple([
    { shelf: "books", _id: "book1", _lastUpdated: 100, title: "stale" },
  ]);
  assert.equal(res.payload.results.stale, 1);
  const stored = fakeState.docs.get(`${USER_ID}_book1`);
  assert.equal(stored._lastUpdated, 200);
  assert.equal(stored.title, "fresh");
});

test("putMultiple tombstones deletions and lets a newer live write resurrect", async () => {
  await callPutMultiple([
    { shelf: "books", _id: "book1", _lastUpdated: 100, title: "Dune" },
  ]);
  const tombstone = await callPutMultiple([
    { shelf: "books", _id: "book1", _lastUpdated: 200, deleted: true },
  ]);
  assert.equal(tombstone.payload.results.stale, 0);
  const tombstoned = fakeState.docs.get(`${USER_ID}_book1`);
  assert.ok(tombstoned, "tombstone soft-deletes instead of removing the record");
  assert.equal(tombstoned.deleted, true);
  assert.equal(tombstoned._lastUpdated, 200);

  const older = await callPutMultiple([
    { shelf: "books", _id: "book1", _lastUpdated: 150, title: "stale edit" },
  ]);
  assert.equal(older.payload.results.stale, 1, "stale edit cannot resurrect");

  const newer = await callPutMultiple([
    { shelf: "books", _id: "book1", _lastUpdated: 300, title: "Dune again" },
  ]);
  assert.equal(newer.payload.results.stale, 0);
  const resurrected = fakeState.docs.get(`${USER_ID}_book1`);
  assert.equal(resurrected.deleted, false, "live write clears the tombstone flag");
  assert.equal(resurrected.title, "Dune again");
});

test("putMultiple settles with per-entry errors when an entry is invalid", async () => {
  const res = await callPutMultiple([
    { _id: "no-shelf", _lastUpdated: 100 },
    { shelf: "books", _id: "book1", _lastUpdated: 100 },
  ]);
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.results.errors.length, 1);
  assert.equal(res.payload.results.errors[0].entryId, "no-shelf");
  assert.ok(fakeState.docs.has(`${USER_ID}_book1`), "valid entry still written");
});

test("getAll reports a verified-complete snapshot including tombstones", async () => {
  await callPutMultiple(
    [
      { shelf: "books", _id: "1700000000000_ab12", _lastUpdated: 100 },
      { shelf: "books", _id: "book2", _lastUpdated: 200, deleted: true },
    ],
    "short-user"
  );
  const res = await callGetAll("short-user");
  assert.equal(res.statusCode, 200);
  const response = res.payload.response;
  assert.deepEqual(response.snapshot, { complete: true, count: 2 });
  assert.equal(response.shelves.books.length, 2);
  const tombstone = response.shelves.books.find(
    (entry) => entry._id === "book2"
  );
  assert.ok(tombstone, "tombstone reaches the snapshot");
  assert.equal(tombstone.deleted, true);
  assert.equal(
    response.shelves.books.every((entry) => !entry._id.includes("_short-user")),
    true
  );
  assert.equal(
    response.shelves.books.some((entry) => entry._id === "1700000000000_ab12"),
    true,
    "local ids keep their underscores when localized"
  );
});

test("getAll returns 500 instead of a silently partial snapshot when the scan fails", async () => {
  fakeState.failFind = true;
  const res = await callGetAll();
  assert.equal(res.statusCode, 500);
  assert.equal(res.payload.response, undefined);
});