export const bulkSetStatus = async (ids, status, api) => {
  const results = await Promise.allSettled(
    ids.map(async (id) => {
      const book = await api.getBook("_id", id);
      if (book === undefined) {
        return null;
      }
      const updated = { ...book, status, _lastUpdated: Date.now() };
      await api.setBook(updated, "_id", true);
      return updated;
    })
  );
  const updated = results
    .filter((result) => result.status === "fulfilled" && result.value !== null)
    .map((result) => result.value);
  let failures = results.filter(
    (result) => result.status === "rejected"
  ).length;
  if (updated.length > 0) {
    try {
      await api.syncMultipleToCloud(updated);
    } catch (error) {
      console.log(error);
      failures += updated.length;
    }
  }
  return { failures };
};

export const bulkDelete = async (ids, api) => {
  const results = await Promise.allSettled(
    ids.map((id) => api.deleteBook({ _id: id }, "_id"))
  );
  return {
    failures: results.filter((result) => result.status === "rejected").length,
  };
};
