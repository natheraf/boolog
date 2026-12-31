export const bulkSetStatus = (ids, status, api) =>
  Promise.all(
    ids.map(async (id) => {
      const book = await api.getBook("_id", id);
      if (book === undefined) {
        return;
      }
      await api.setBook({ ...book, status }, "_id");
    })
  );

export const bulkDelete = (ids, api) =>
  Promise.all(ids.map((id) => api.deleteBook({ _id: id }, "_id")));