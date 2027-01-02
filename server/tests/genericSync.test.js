// Sync reconciliation tests for the generic controller (ticket #118):
// deletions on the epubData path become tombstones, and tombstones are
// monotonic (a stale delete cannot erase a newer live record).
//
// No mongod is reachable in this environment, so the database module is
// replaced with an in-memory fake before the controller loads it (same
// require.cache injection pattern signupVerification.test.js uses for
// nodemailer).
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const fakeState = { docs: new Map() };

const matchesFilter = (doc, filter) => {
  if (doc === undefined || doc._id !== filter._id) {
    return false;
  }
  if (filter.$or === undefined) {
    return true;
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

const applySet = (doc, set) => {
  for (const [path, value] of Object.entries(set)) {
    const segments = path.split(".");
    let target = doc;
    for (const segment of segments.slice(0, -1)) {
      if (typeof target[segment] !== "object" || target[segment] === null) {
        target[segment] = {};
      }
      target = target[segment];
    }
    target[segments.at(-1)] = value;
  }
};

const fakeCollection = {
  updateOne: async (filter, update, options) => {
    const existing = fakeState.docs.get(filter._id);
    if (matchesFilter(existing, filter)) {
      applySet(existing, update.$set ?? {});
      return { matchedCount: 1, modifiedCount: 1 };
    }
    if (options?.upsert === true) {
      const doc = { _id: filter._id };
      applySet(doc, update.$set ?? {});
      applySet(doc, update.$setOnInsert ?? {});
      fakeState.docs.set(filter._id, doc);
      return { matchedCount: 0, upsertedCount: 1 };
    }
    return { matchedCount: 0, modifiedCount: 0 };
  },
};

const databasePath = require.resolve("../mongo/database");
require.cache[databasePath] = {
  id: databasePath,
  filename: databasePath,
  loaded: true,
  exports: {
    getDatabase: async () => ({ collection: () => fakeCollection }),
  },
};

const controller = require("../mongo/controller/generic.controller");

const USER_ID = "507f1f77bcf86cd799439011";

const createRes = () => {
  const res = {
    statusCode: null,
    payload: undefined,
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
  res.settled = false;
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

const callUpdateMultiple = async (entries) => {
  const req = {
    userId: USER_ID,
    database: "userAppData",
    collection: "epubData",
    body: { data: entries },
  };
  const res = createRes();
  controller.updateMultiple(req, res);
  await withTimeout(res.settledPromise, "updateMultiple response");
  return res;
};

const callDotNotationMultiple = async (entries) => {
  const req = {
    userId: USER_ID,
    database: "userAppData",
    collection: "epubData",
    body: { data: entries },
  };
  const res = createRes();
  controller.dotNotationMultiple(req, res);
  await withTimeout(res.settledPromise, "dotNotationMultiple response");
  return res;
};

beforeEach(() => {
  fakeState.docs.clear();
});

test("updateMultiple turns deletions into tombstones instead of removing records", async () => {
  await callUpdateMultiple([
    { key: "book1", memos: { m1: { text: "hi" } }, _lastUpdated: 100 },
  ]);
  await callUpdateMultiple([{ deleted: true, key: "book1", _lastUpdated: 200 }]);
  const stored = fakeState.docs.get(`${USER_ID}_book1`);
  assert.ok(stored, "record survives as a tombstone");
  assert.equal(stored.deleted, true);
  assert.equal(stored._lastUpdated, 200);
});

test("updateMultiple rejects stale tombstones", async () => {
  await callUpdateMultiple([
    { key: "book1", _lastUpdated: 300, progress: { spine: 5 } },
  ]);
  await callUpdateMultiple([{ deleted: true, key: "book1", _lastUpdated: 100 }]);
  const stored = fakeState.docs.get(`${USER_ID}_book1`);
  assert.notEqual(stored.deleted, true, "stale delete cannot erase newer data");
  assert.equal(stored._lastUpdated, 300);
});

test("updateMultiple live writes clear a tombstone flag", async () => {
  await callUpdateMultiple([
    { key: "book1", _lastUpdated: 100 },
    { deleted: true, key: "book1", _lastUpdated: 200 },
  ]);
  await callUpdateMultiple([{ key: "book1", progress: { spine: 1 }, _lastUpdated: 300 }]);
  const stored = fakeState.docs.get(`${USER_ID}_book1`);
  assert.equal(stored.deleted, false, "resurrection clears the tombstone");
  assert.equal(stored.progress.spine, 1);
});

test("dotNotationMultiple tombstones a path with a monotonic marker", async () => {
  await callDotNotationMultiple([
    {
      entryId: "book1",
      key: "memos.m1",
      m1: { text: "hi" },
      _lastUpdated: 100,
    },
  ]);
  await callDotNotationMultiple([
    { entryId: "book1", key: "memos.m1", deleted: true, _lastUpdated: 200 },
  ]);
  const stored = fakeState.docs.get(`${USER_ID}_book1`);
  assert.deepEqual(stored.memos.m1, { deleted: true, _lastUpdated: 200 });
  assert.equal(stored._lastUpdated, 200, "doc timestamp moves with the tombstone");
});

test("dotNotationMultiple rejects stale path tombstones", async () => {
  await callDotNotationMultiple([
    {
      entryId: "book1",
      key: "memos.m1",
      m1: { text: "hi" },
      _lastUpdated: 300,
    },
  ]);
  await callDotNotationMultiple([
    { entryId: "book1", key: "memos.m1", deleted: true, _lastUpdated: 100 },
  ]);
  const stored = fakeState.docs.get(`${USER_ID}_book1`);
  assert.deepEqual(stored.memos.m1, { text: "hi" });
});

test("dotNotationMultiple live path writes clear the document tombstone flag", async () => {
  await callUpdateMultiple([{ key: "book1", _lastUpdated: 100 }]);
  await callUpdateMultiple([{ deleted: true, key: "book1", _lastUpdated: 200 }]);
  await callDotNotationMultiple([
    {
      entryId: "book1",
      key: "progress",
      progress: { spine: 2 },
      _lastUpdated: 300,
    },
  ]);
  const stored = fakeState.docs.get(`${USER_ID}_book1`);
  assert.equal(stored.deleted, false);
  assert.equal(stored.progress.spine, 2);
});