export const lastUpdatedOf = (entry) =>
  entry !== null && typeof entry?._lastUpdated === "number"
    ? entry._lastUpdated
    : 0;

export const verifyBooksSnapshot = (payload) => {
  const shelves = payload?.shelves ?? {};
  const snapshot = payload?.snapshot;
  const listedCount = Object.values(shelves).reduce(
    (sum, items) => sum + items.length,
    0
  );
  if (snapshot?.complete !== true) {
    return {
      verified: false,
      reason: "server did not confirm the snapshot is complete",
    };
  }
  if (snapshot.count !== listedCount) {
    return {
      verified: false,
      reason: `snapshot count mismatch (server said ${snapshot.count}, listed ${listedCount})`,
    };
  }
  const remoteBooks = new Map();
  for (const items of Object.values(shelves)) {
    for (const item of items) {
      remoteBooks.set(item._id, item);
    }
  }
  return { verified: true, remoteBooks };
};

export const reconcileBooks = ({ localBooks, remoteBooks }) => {
  const applyLocally = [];
  const pushToCloud = [];
  const remaining = new Map(remoteBooks);
  for (const book of localBooks) {
    const remote = remaining.get(book._id);
    remaining.delete(book._id);
    if (remote === undefined) {
      pushToCloud.push(book);
      continue;
    }
    if (remote.deleted === true) {
      if (lastUpdatedOf(book) > lastUpdatedOf(remote)) {
        pushToCloud.push(book);
      } else {
        applyLocally.push({ type: "delete", book });
      }
      continue;
    }
    if (lastUpdatedOf(book) > lastUpdatedOf(remote)) {
      pushToCloud.push(book);
    } else if (lastUpdatedOf(remote) > lastUpdatedOf(book)) {
      applyLocally.push({ type: "upsert", book: remote });
    }
  }
  for (const remote of remaining.values()) {
    if (remote.deleted === true) {
      continue;
    }
    applyLocally.push({ type: "upsert", book: remote });
  }
  return { applyLocally, pushToCloud };
};

export const groupEpubRowsByEntry = (rows) => {
  const entries = new Map();
  for (const row of rows) {
    const key = row.entryId ?? row.key;
    const entry = entries.get(key) ?? { rows: [], lastUpdated: 0 };
    entry.rows.push(row);
    entry.lastUpdated = Math.max(entry.lastUpdated, lastUpdatedOf(row));
    entries.set(key, entry);
  }
  return entries;
};

export const stripDeletedEpubData = (doc) => {
  const res = {};
  for (const [field, value] of Object.entries(doc)) {
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      res[field] = value;
      continue;
    }
    if (value.deleted === true) {
      continue;
    }
    const nested = {};
    let stripped = false;
    for (const [subKey, subValue] of Object.entries(value)) {
      if (
        subValue !== null &&
        typeof subValue === "object" &&
        !Array.isArray(subValue) &&
        subValue.deleted === true
      ) {
        stripped = true;
        continue;
      }
      nested[subKey] = subValue;
    }
    res[field] = stripped ? nested : value;
  }
  return res;
};

export const reconcileEpubEntries = ({
  localEntries,
  remoteEntries,
  skipKeys = new Set(),
}) => {
  const applyLocally = [];
  const pushKeys = [];
  const remaining = new Map(remoteEntries);
  for (const [key, local] of localEntries) {
    if (skipKeys.has(key)) {
      continue;
    }
    const remote = remaining.get(key);
    remaining.delete(key);
    if (remote === undefined) {
      pushKeys.push(key);
      continue;
    }
    if (remote.deleted === true) {
      if (local.lastUpdated > lastUpdatedOf(remote)) {
        pushKeys.push(key);
      } else {
        applyLocally.push({ type: "tombstone", key });
      }
      continue;
    }
    if (local.lastUpdated > lastUpdatedOf(remote)) {
      pushKeys.push(key);
    } else if (lastUpdatedOf(remote) > local.lastUpdated) {
      applyLocally.push({
        type: "merge",
        key,
        entry: stripDeletedEpubData(remote),
      });
    }
  }
  for (const [key, remote] of remaining) {
    if (remote.deleted === true) {
      continue;
    }
    applyLocally.push({
      type: "merge",
      key,
      entry: stripDeletedEpubData(remote),
    });
  }
  return { applyLocally, pushKeys };
};