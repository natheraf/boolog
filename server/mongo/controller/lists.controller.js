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

/**
 * Creates, updates, or tombstones entries. Deletions are soft: the record
 * stays with `deleted: true` so every device learns about the deletion.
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
  const operations = [];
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
    const stored = { ...entry, _lastUpdated: lastUpdated };
    delete stored._id;
    delete stored._userId;
    operations.push({
      updateOne: {
        filter: monotonicFilter(getCloudId(req.userId, entryId), lastUpdated),
        update: {
          $set: { ...stored, deleted: entry.deleted === true },
          $setOnInsert: { _userId: req.userId },
        },
        upsert: true,
      },
    });
  }

  const respond = () => {
    const written = operations.length;
    res.status(200).send({
      results: { stale: 0, errors },
      lastWritten: req.lastWritten,
      message: `Successfully updated ${written} entries with ${errors.length} errors`,
    });
  };

  if (operations.length === 0) {
    return respond();
  }

  getDatabase("userLists")
    .then((db) => db.collection("v1").bulkWrite(operations, { ordered: false }))
    .then((bulkResult) => {
      const stale = Math.max(
        0,
        operations.length - bulkResult.matchedCount - bulkResult.upsertedCount
      );
      res.status(200).send({
        results: { stale, errors },
        lastWritten: req.lastWritten,
        message: `Successfully updated ${
          operations.length - stale
        } entries, rejected ${stale} stale writes, ${errors.length} errors`,
      });
    })
    .catch((error) =>
      res
        .status(500)
        .send({ message: "bulk write failed", error: error?.message })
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
