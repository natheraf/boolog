const { ObjectId } = require("mongodb");
const { getDatabase } = require("../database");
const {
  bodyMissingRequiredFields,
  urlQueryMissingRequiredFields,
  getCloudId,
  localizeCloudId,
} = require("../middleware/utils");

const lastUpdatedOf = (entry) =>
  typeof entry._lastUpdated === "number" ? entry._lastUpdated : 0;

// A tombstone only lands when it is at least as fresh as what the cloud
// holds, so a stale delete can never erase a newer live record.
const monotonicFilter = (cloudId, lastUpdated) => ({
  _id: cloudId,
  $or: [
    { _lastUpdated: { $exists: false } },
    { _lastUpdated: { $lte: lastUpdated } },
  ],
});

const updateMultiple = (req, res) => {
  const userRequiredBody = ["data"];
  const missing = bodyMissingRequiredFields(req, userRequiredBody);
  if (missing) {
    return res?.status(400).send(missing);
  }

  const entries = req.body.data;
  getDatabase(req.database).then(async (db) => {
    const log = [];
    for (const entry of entries) {
      const id = getCloudId(req.userId, entry.key);
      const lastUpdated = lastUpdatedOf(entry);
      if (entry.deleted) {
        // Soft delete: the record stays with `deleted: true` so every
        // device learns about the deletion instead of guessing from absence.
        await db
          .collection(req.collection)
          .updateOne(monotonicFilter(id, lastUpdated), {
            $set: { deleted: true, _lastUpdated: lastUpdated },
          });
        continue;
      }
      delete entry.key;
      delete entry.entryId;
      await db.collection(req.collection).updateOne(
        { _id: id },
        {
          $set: { ...entry, deleted: false },
          $setOnInsert: {
            _userId: req.userId,
          },
        },
        { upsert: true }
      );
    }
    res.status(200).send({ message: `updated ${entries.length} objects`, log });
  });
};

const dotNotationMultiple = (req, res) => {
  const userRequiredBody = ["data"];
  const missing = bodyMissingRequiredFields(req, userRequiredBody);
  if (missing) {
    return res?.status(400).send(missing);
  }

  const entries = req.body.data;
  getDatabase(req.database).then(async (db) => {
    const log = [];
    for (const entry of entries) {
      const id = getCloudId(req.userId, entry.entryId);
      delete entry.entryId;
      const key = entry.key;
      delete entry.key;
      const lastUpdated = lastUpdatedOf(entry);
      if (entry.deleted) {
        // Path-level tombstone: the value becomes `{deleted: true}` so other
        // devices drop the path instead of resurrecting it from a stale doc.
        await db
          .collection(req.collection)
          .updateOne(monotonicFilter(id, lastUpdated), {
            $set: {
              [key]: { deleted: true, _lastUpdated: lastUpdated },
              _lastUpdated: lastUpdated,
            },
          });
        continue;
      }
      const last = key.substring(key.lastIndexOf(".") + 1);
      const set = {
        [key]: entry.hasOwnProperty(last) ? entry[last] : entry,
        deleted: false,
      };
      // Keep the doc timestamp authoritative even if the client omits its
      // synthetic marker row: tombstone monotonicity reads this field.
      if (typeof entry._lastUpdated === "number") {
        set._lastUpdated = entry._lastUpdated;
      }
      await db.collection(req.collection).updateOne(
        { _id: id },
        {
          $set: set,
          $setOnInsert: {
            _userId: req.userId,
          },
        },
        { upsert: true }
      );
    }
    res.status(200).send({ message: `updated ${entries.length} objects`, log });
  });
};

const putMultiple = (req, res) => {
  const userRequiredBody = ["data"];
  const missing = bodyMissingRequiredFields(req, userRequiredBody);
  if (missing) {
    return res?.status(400).send(missing);
  }

  const entries = req.body.data;
  getDatabase(req.database).then(async (db) => {
    for (const entry of entries) {
      entry._id = ObjectId.createFromHexString(
        getCloudId(req.userId, entry._id)
      );
      entry._userId = req.userId;
      await db.collection(req.collection).replaceOne(
        {
          _id: entry._id,
        },
        entry,
        { upsert: true }
      );
    }
    res.status(200).send({
      message: `updated ${entries.length} object(s) in ${req.collection}`,
    });
  });
};

const getOne = (req, res) => {
  const missing = urlQueryMissingRequiredFields(req, [
    "key",
    "database",
    "collection",
  ]);
  if (missing) {
    return res?.status(400).send(missing);
  }

  getDatabase(req.database).then((db) => {
    db.collection(req.collection)
      .findOne({ userId: req.userId, _id: getCloudId(req.query.key) })
      .then((data) => {
        if (data === null) {
          return res.status(404).send({
            message: `Requested item with key ${req.query.key} is not found`,
          });
        }
        delete data._id;
        delete data._userId;
        res.status(200).send({
          message: "item found",
          data,
        });
      });
  });
};

const getAll = (req, res) => {
  getDatabase(req.database)
    .then(async (db) => {
      let data;
      try {
        data = await db
          .collection(req.collection)
          .find({ _userId: req.userId })
          .toArray();
      } catch (error) {
        return res
          .status(500)
          .send({ message: "snapshot failed", error: error?.message });
      }
      data.forEach((entry) => {
        delete entry._userId;
        entry._id = localizeCloudId(entry._id);
      });
      res.status(200).send({
        lastWritten: req.lastWritten ?? -1,
        epubData: data,
        snapshot: { complete: true, count: data.length },
        message: `${data.length} found`,
      });
    })
    .catch((error) =>
      res
        .status(500)
        .send({ message: "snapshot failed", error: error?.message })
    );
};

const generic = {
  getAll,
  getOne,
  putMultiple,
  dotNotationMultiple,
  updateMultiple,
};

module.exports = generic;
