import { bulkDelete, bulkSetStatus } from "./bulkActions";

const makeApi = (books) => ({
  getBook: jest.fn((key, value) =>
    Promise.resolve(key === "_id" ? books[value] : undefined)
  ),
  setBook: jest.fn((data) => Promise.resolve(data._id)),
  deleteBook: jest.fn(() => Promise.resolve()),
});

test("bulk status change rewrites each stored record with the new status", async () => {
  const books = {
    1: { _id: 1, title: "First", status: "Reading" },
    2: { _id: 2, title: "Second", status: "Paused" },
  };
  const api = makeApi(books);

  await bulkSetStatus([1, 2], "Finished", api);

  expect(api.setBook).toHaveBeenCalledTimes(2);
  expect(api.setBook).toHaveBeenCalledWith(
    { _id: 1, title: "First", status: "Finished" },
    "_id"
  );
  expect(api.setBook).toHaveBeenCalledWith(
    { _id: 2, title: "Second", status: "Finished" },
    "_id"
  );
});

test("bulk status change skips books that no longer exist", async () => {
  const api = makeApi({ 1: { _id: 1, status: "Reading" } });

  await bulkSetStatus([1, 404], "Dropped", api);

  expect(api.getBook).toHaveBeenCalledTimes(2);
  expect(api.setBook).toHaveBeenCalledTimes(1);
  expect(api.setBook.mock.calls[0][0].status).toBe("Dropped");
});

test("bulk delete removes every selected book through the per-book path", async () => {
  const api = makeApi({});

  await bulkDelete([1, 2, 3], api);

  expect(api.deleteBook).toHaveBeenCalledTimes(3);
  expect(api.deleteBook).toHaveBeenCalledWith({ _id: 2 }, "_id");
});