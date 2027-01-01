const { getDatabase } = require("../database");
const {
  bodyMissingRequiredFields,
  arrayToComplexListString,
  urlQueryMissingRequiredFields,
  getCloudId,
  localizeCloudId,
} = require("../middleware/utils");

const lastUpdatedOf = (entry) =>
  typeof entry._lastUpdated === "number" ? entry._lastUpdated : 0;

// A write only lands when it is at least as fresh as what the cloud holds,
// so a stale client can never clobber a newer record (tombstones included).
const monotonicFilter = (cloudId, lastUpdated) => ({
  _id: cloudId,
  $or: [
    { _lastUpdated: { $exists: false } },
    { _lastUpdated: { $lte: lastUpdated } },
  ],
});

// Applies one entry's write. The monotonic filter plus upsert is the whole
// conflict protocol; the one collision is E11000, raised when the upsert's
// insert hits an _id that already exists — that happens exactly when the
// cloud record is newer than this write, or when a concurrent writer won the
// insert race first. Retrying without upsert resolves both races honestly:
// apply when the stored record is not newer (fresh wins), otherwise count
// the write as stale. Never a 500, never a clobber.
const applyWrite = async (collection, cloudId, stored, lastUpdated, userId) => {
  const filter = monotonicFilter(cloudId, lastUpdated);
  const update = {
    $set: stored,
    $setOnInsert: { _userId: userId },
  };
  try {
    await collection.updateOne(filter, update, { upsert: true });
    return false;
  } catch (error) {
    if (error?.code !== 11000) {
      throw error;
    }
  }
  const result = await collection.updateOne(filter, update, { upsert: false });
  return result.matchedCount !== 1;
};

/**
 * Creates, updates, or tombstones entries. Deletions are soft: the record
 * stays with `deleted: true` so every device learns about the deletion.
 * Writes are applied one entry at a time: shelf-sized volumes, and a stale
 * write must answer 200 with a stale count, not poison a bulk batch.
 * @param {Object} req
 * @param {Object} res
 */
exports.putMultiple = (req, res) => {
  const userRequiredBody = ["data"];
  const missing = bodyMissingRequiredFields(req, userRequiredBody);
  if (missing) {
    return res?.status(400).send(missing);
  }
  const entries = req.body.data;
  if (Array.isArray(entries) === false) {
    return res?.status(400).send({ message: "data is not array" });
  }

  const errors = [];
  const writes = [];
  for (const entry of entries) {
    const entryId = entry?._id;
    if (
      typeof entry?.shelf !== "string" ||
      typeof entryId !== "string" ||
      entryId.length === 0
    ) {
      errors.push({
        entryId: entryId ?? null,
        type: "error",
        message: "entry needs a string shelf and _id",
      });
      continue;
    }
    const lastUpdated = lastUpdatedOf(entry);
    const stored = {
      ...entry,
      _lastUpdated: lastUpdated,
      deleted: entry.deleted === true,
    };
    delete stored._id;
    delete stored._userId;
    writes.push({
      cloudId: getCloudId(req.userId, entryId),
      stored,
      lastUpdated,
    });
  }

  const respond = (stale) => {
    res.status(200).send({
      results: { stale, errors },
      lastWritten: req.lastWritten,
      message: `Successfully updated ${
        writes.length - stale
      } entries, rejected ${stale} stale writes, ${errors.length} errors`,
    });
  };

  if (writes.length === 0) {
    return respond(0);
  }

  getDatabase("userLists")
    .then(async (db) => {
      const collection = db.collection("v1");
      let stale = 0;
      for (const write of writes) {
        if (
          await applyWrite(
            collection,
            write.cloudId,
            write.stored,
            write.lastUpdated,
            req.userId
          )
        ) {
          stale += 1;
        }
      }
      respond(stale);
    })
    .catch((error) =>
      res
        .status(500)
        .send({ message: "sync write failed", error: error?.message })
    );
};

exports.getAll = (req, res) => {
  const response = { shelves: {}, lastWritten: req.lastWritten ?? -1 };

  getDatabase("userLists")
    .then(async (db) => {
      let count = 0;
      const entryCursor = db.collection("v1").find({ _userId: req.userId });
      for await (const entry of entryCursor) {
        delete entry._userId;
        entry._id = localizeCloudId(entry._id);
        count += 1;
        if (response.shelves.hasOwnProperty(entry.shelf) === false) {
          response.shelves[entry.shelf] = [];
        }
        response.shelves[entry.shelf].push(entry);
      }
      response.snapshot = { complete: true, count };
      response.message = "Successfully retrieved all entries";
      res.status(200).send({ response });
    })
    .catch((error) =>
      res
        .status(500)
        .send({ message: "snapshot failed", error: error?.message })
    );
};

exports.getMultiple = (req, res) => {
  const userRequiredBody = ["shelves"];
  const missing = urlQueryMissingRequiredFields(req, userRequiredBody);
  if (missing) {
    return res?.status(400).send(missing);
  }
  const shelves = JSON.parse(req.query.shelves);

  const response = { shelves: {} };
  getDatabase("userLists").then(async (db) => {
    for (const shelf of shelves) {
      response.shelves[shelf] = await db
        .collection("v1")
        .find({ _userId: req.userId, shelf })
        .toArray();
      response.shelves[shelf].forEach((entry) => {
        delete entry._userId;
        entry._id = entry._id.substring(25);
      });
    }
    response.message = `Successfully retrieved entries from ${arrayToComplexListString(
      shelves
    )}`;
    res.status(200).send(response);
  });
};
