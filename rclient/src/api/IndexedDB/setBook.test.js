import { setBook } from "./Books";
import { openDatabase } from "./common";
import { handleSimpleRequest } from "../Axios";

global.IDBKeyRange = { only: (value) => value };

jest.mock("../Axios", () => ({
  handleSimpleRequest: jest.fn(),
}));

jest.mock("./Files", () => ({
  deleteFile: jest.fn(() => Promise.resolve()),
  getFile: jest.fn(() => Promise.resolve()),
}));

jest.mock("./epubData", () => ({
  deleteAllEpubDataOfKey: jest.fn(() => Promise.resolve()),
}));

jest.mock("../../features/files/fileUtils", () => ({
  addEpub: jest.fn(),
}));

jest.mock("./common", () => ({
  getUserDB: jest.fn(() => "user1"),
  getNewId: jest.fn(() => "1_new"),
  openDatabase: jest.fn(),
}));

const asyncRequest = (result) => {
  const request = {};
  setTimeout(() => {
    if (request.onsuccess) {
      request.onsuccess({ target: { result } });
    }
  }, 0);
  return request;
};

const mockDbWithRecord = (record) => {
  const store = {
    get: () => asyncRequest(record),
    put: () => asyncRequest(record._id),
    index: () => ({ get: () => asyncRequest(undefined) }),
  };
  openDatabase.mockImplementation((_name, _version, crudFn) =>
    crudFn({
      transaction: () => ({ objectStore: () => store }),
      close: () => {},
    })
  );
};

beforeEach(() => {
  localStorage.setItem("isLoggedIn", "true");
});

afterEach(() => {
  localStorage.removeItem("isLoggedIn");
  jest.clearAllMocks();
});

test("setBook rejects when the cloud sync of the update fails", async () => {
  mockDbWithRecord({ _id: "book-1", title: "Stored" });
  handleSimpleRequest.mockRejectedValue(new Error("network down"));

  await expect(
    setBook({ _id: "book-1", title: "Updated" }, "_id")
  ).rejects.toThrow();
});

test("setBook resolves with the book id when the cloud sync succeeds", async () => {
  mockDbWithRecord({ _id: "book-1", title: "Stored" });
  handleSimpleRequest.mockResolvedValue({});

  await expect(
    setBook({ _id: "book-1", title: "Updated" }, "_id")
  ).resolves.toBe("book-1");
});

test("setBook adds an _id-bearing record under its own _id instead of merging into the xId match", async () => {
  const store = {
    get: () => asyncRequest(undefined),
    put: jest.fn((obj) => asyncRequest(obj._id)),
    add: jest.fn((obj) => asyncRequest(obj._id)),
    index: () => ({
      get: () =>
        asyncRequest({ _id: "book-1", xId: "shared", title: "Stored" }),
    }),
  };
  openDatabase.mockImplementation((_name, _version, crudFn) =>
    crudFn({
      transaction: () => ({ objectStore: () => store }),
      close: () => {},
    })
  );

  const result = await setBook(
    { _id: "cloud-1", xId: "shared", title: "Cloud" },
    "_id",
    true
  );

  expect(store.put).not.toHaveBeenCalled();
  expect(store.add).toHaveBeenCalledTimes(1);
  expect(store.add.mock.calls[0][0]._id).toBe("cloud-1");
  expect(result).toBe("cloud-1");
  expect(handleSimpleRequest).not.toHaveBeenCalled();
});

test("setBook still merges an _id-less record into the xId match (search-add dedupe)", async () => {
  const store = {
    get: () => asyncRequest(undefined),
    put: jest.fn((obj) => asyncRequest(obj._id)),
    add: jest.fn(),
    index: () => ({
      get: () => asyncRequest({ _id: "book-1", xId: "shared" }),
    }),
  };
  openDatabase.mockImplementation((_name, _version, crudFn) =>
    crudFn({
      transaction: () => ({ objectStore: () => store }),
      close: () => {},
    })
  );
  handleSimpleRequest.mockResolvedValue({});

  const result = await setBook({ xId: "shared", status: "Finished" }, "_id");

  expect(store.put).toHaveBeenCalledTimes(1);
  expect(store.put.mock.calls[0][0]._id).toBe("book-1");
  expect(store.add).not.toHaveBeenCalled();
  expect(result).toBe("book-1");
});
