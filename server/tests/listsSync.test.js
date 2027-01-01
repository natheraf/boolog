// Sync reconciliation tests for the lists controller (ticket #118).
//
// No mongod is reachable in this environment, so the database module is
// replaced with an in-memory fake before the controller loads it (same
// require.cache injection pattern signupVerification.test.js uses for
// nodemailer). The fake implements the documented semantics of the query
// operators the controller relies on: _id equality, $exists, and $lte —
// plus the _id uniqueness constraint that makes a colliding upsert die with
// E11000 in real MongoDB. Without that enforcement the fake lets stale
// writes slip through as silent no-ops and cannot see the collision bug.
const { test, beforeEach } = require("node:test");
const assert = require("node:assert/strict");

const fakeState = { docs: new Map(), failFind: false, raceInsert: null };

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
  updateOne: async (filter, update, options = {}) => {
    const existing = fakeState.docs.get(filter._id);
    if (matchesMonotonicFilter(existing, filter)) {
      fakeState.docs.set(filter._id, {
        ...existing,
        ...update.$set,
        ...update.$setOnInsert,
      });
      return { matchedCount: 1, modifiedCount: 1, upsertedCount: 0 };
    }
    if (options.upsert === true) {
      // raceInsert simulates a concurrent writer landing a document between
      // this write's filter evaluation and its insert — the _id collision
      // real MongoDB raises as E11000 (code 11000).
      if (fakeState.raceInsert !== null && fakeState.raceInsert.cloudId === filter._id) {
        const race = fakeState.raceInsert;
        fakeState.raceInsert = null;
        fakeState.docs.set(race.cloudId, race.doc);
      }
      if (fakeState.docs.has(filter._id)) {
        const error = new Error(
          `E11000 duplicate key error collection: userLists.v1 index: _id_ dup key: { _id: "${filter._id}" }`
        );
        error.code = 11000;
        throw error;
      }
      fakeState.docs.set(filter._id, {
        _id: filter._id,
        ...update.$set,
        ...update.$setOnInsert,
      });
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
    }
    return { matchedCount: 0, modifiedCount: 0, upsertedCount: 0 };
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
  fakeState.raceInsert = null;
});

test("fake DB enforces _id uniqueness on upsert with E11000, like real MongoDB", async () => {
  fakeState.docs.set("collide", { _id: "collide", _lastUpdated: 500 });
  await assert.rejects(
    fakeCollection.updateOne(
      {
        _id: "collide",
        $or: [{ _lastUpdated: { $exists: false } }, { _lastUpdated: { $lte: 100 } }],
      },
      { $set: { title: "stale" } },
      { upsert: true }
    ),
    (error) => error.code === 11000,
    "a colliding upsert must die with E11000 or the harness hides the bug class"
  );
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

// Regression catcher for the E11000-on-upsert-collision bug: the stale write
// misses the monotonic filter against an existing newer record, so the old
// bulkWrite+upsert path answered 500 instead of 200 + stale=1.
test("putMultiple rejects stale writes and leaves the stored record alone", async () => {
  await callPutMultiple([
    { shelf: "books", _id: "book1", _lastUpdated: 200, title: "fresh" },
  ]);
  const res = await callPutMultiple([
    { shelf: "books", _id: "book1", _lastUpdated: 100, title: "stale" },
  ]);
  assert.equal(res.statusCode, 200, "stale writes answer 200, never 500");
  assert.equal(res.payload.results.stale, 1);
  assert.equal(res.payload.results.errors.length, 0);
  const stored = fakeState.docs.get(`${USER_ID}_book1`);
  assert.equal(stored._lastUpdated, 200);
  assert.equal(stored.title, "fresh");
});

test("putMultiple rejects stale tombstones with 200 and a stale count", async () => {
  await callPutMultiple([
    { shelf: "books", _id: "book1", _lastUpdated: 200, title: "fresh" },
  ]);
  const res = await callPutMultiple([
    { shelf: "books", _id: "book1", _lastUpdated: 100, deleted: true },
  ]);
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.results.stale, 1);
  const stored = fakeState.docs.get(`${USER_ID}_book1`);
  assert.equal(stored.deleted, false, "stale tombstone cannot kill a newer record");
});

test("putMultiple degrades an insert race against a newer record into a stale count", async () => {
  // A concurrent writer lands a newer document while this write's upsert is
  // in flight: the insert collides (E11000), and the retry must resolve the
  // race as stale — no 500, no clobber of the newer record.
  fakeState.raceInsert = {
    cloudId: `${USER_ID}_racebook`,
    doc: {
      _id: `${USER_ID}_racebook`,
      _userId: USER_ID,
      shelf: "books",
      _lastUpdated: 500,
      title: "winner",
    },
  };
  const res = await callPutMultiple([
    { shelf: "books", _id: "racebook", _lastUpdated: 100, title: "loser" },
  ]);
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.results.stale, 1);
  const stored = fakeState.docs.get(`${USER_ID}_racebook`);
  assert.equal(stored._lastUpdated, 500);
  assert.equal(stored.title, "winner");
});

test("putMultiple lets the fresher writer win when an older record lands mid-write", async () => {
  // Same collision, opposite resolution: the concurrent document is older,
  // so the retry's monotonic filter matches and this write applies.
  fakeState.raceInsert = {
    cloudId: `${USER_ID}_racebook2`,
    doc: {
      _id: `${USER_ID}_racebook2`,
      _userId: USER_ID,
      shelf: "books",
      _lastUpdated: 50,
      title: "slower writer",
    },
  };
  const res = await callPutMultiple([
    { shelf: "books", _id: "racebook2", _lastUpdated: 100, title: "faster writer" },
  ]);
  assert.equal(res.statusCode, 200);
  assert.equal(res.payload.results.stale, 0);
  const stored = fakeState.docs.get(`${USER_ID}_racebook2`);
  assert.equal(stored._lastUpdated, 100);
  assert.equal(stored.title, "faster writer");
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