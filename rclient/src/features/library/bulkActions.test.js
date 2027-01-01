import { bulkDelete, bulkSetStatus } from "./bulkActions";

const makeApi = (books = {}) => ({
  getBook: jest.fn((key, value) =>
    Promise.resolve(key === "_id" ? books[value] : undefined)
  ),
  setBook: jest.fn(() => Promise.resolve()),
  deleteBook: jest.fn(() => Promise.resolve()),
  syncMultipleToCloud: jest.fn(() => Promise.resolve()),
});

test("bulk status change rewrites each stored record with the new status", async () => {
  const books = {
    1: { _id: 1, title: "First", status: "Reading" },
    2: { _id: 2, title: "Second", status: "Paused" },
  };
  const api = makeApi(books);

  const result = await bulkSetStatus([1, 2], "Finished", api);

  expect(result).toEqual({ failures: 0 });
  expect(api.setBook).toHaveBeenCalledTimes(2);
  expect(api.setBook).toHaveBeenCalledWith(
    expect.objectContaining({ _id: 1, title: "First", status: "Finished" }),
    "_id",
    true
  );
  expect(api.setBook).toHaveBeenCalledWith(
    expect.objectContaining({ _id: 2, title: "Second", status: "Finished" }),
    "_id",
    true
  );
});

test("bulk status change syncs every updated book in a single request", async () => {
  const books = {
    1: { _id: 1, title: "First", status: "Reading" },
    2: { _id: 2, title: "Second", status: "Paused" },
  };
  const api = makeApi(books);

  await bulkSetStatus([1, 2], "Finished", api);

  expect(api.syncMultipleToCloud).toHaveBeenCalledTimes(1);
  const synced = api.syncMultipleToCloud.mock.calls[0][0];
  expect(synced).toHaveLength(2);
  expect(synced.map((book) => book._id)).toEqual([1, 2]);
  expect(synced.every((book) => book.status === "Finished")).toBe(true);
  expect(
    synced.every((book) => typeof book._lastUpdated === "number")
  ).toBe(true);
});

test("bulk status change skips books that no longer exist", async () => {
  const api = makeApi({ 1: { _id: 1, status: "Reading" } });

  const result = await bulkSetStatus([1, 404], "Dropped", api);

  expect(result).toEqual({ failures: 0 });
  expect(api.getBook).toHaveBeenCalledTimes(2);
  expect(api.setBook).toHaveBeenCalledTimes(1);
  expect(api.setBook.mock.calls[0][0].status).toBe("Dropped");
  expect(api.syncMultipleToCloud.mock.calls[0][0]).toHaveLength(1);
});

test("bulk status change counts a failed write without aborting the rest", async () => {
  const books = {
    1: { _id: 1, status: "Reading" },
    2: { _id: 2, status: "Reading" },
  };
  const api = makeApi(books);
  api.setBook.mockRejectedValueOnce(new Error("write failed"));

  const result = await bulkSetStatus([1, 2], "Finished", api);

  expect(result.failures).toBe(1);
  expect(api.setBook).toHaveBeenCalledTimes(2);
  expect(api.syncMultipleToCloud.mock.calls[0][0]).toHaveLength(1);
});

test("a failed cloud sync counts every updated book as a failure", async () => {
  const books = {
    1: { _id: 1, status: "Reading" },
    2: { _id: 2, status: "Reading" },
  };
  const api = makeApi(books);
  api.syncMultipleToCloud.mockRejectedValue(new Error("offline"));

  const result = await bulkSetStatus([1, 2], "Finished", api);

  expect(result.failures).toBe(2);
});

test("bulk delete removes every selected book and counts failures", async () => {
  const api = makeApi({});
  api.deleteBook.mockRejectedValueOnce(new Error("delete failed"));

  const result = await bulkDelete([1, 2, 3], api);

  expect(api.deleteBook).toHaveBeenCalledTimes(3);
  expect(api.deleteBook).toHaveBeenCalledWith({ _id: 2 }, "_id");
  expect(result).toEqual({ failures: 1 });
});
