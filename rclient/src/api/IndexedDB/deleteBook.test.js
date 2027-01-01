import { deleteBook } from "./Books";
import { openDatabase } from "./common";
import { deleteFile } from "./Files";
import { deleteAllEpubDataOfKey } from "./epubData";

jest.mock("../Axios", () => ({
  handleSimpleRequest: jest.fn(() => Promise.resolve({})),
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
    delete: () => asyncRequest(undefined),
    index: () => ({ get: () => asyncRequest(record) }),
  };
  openDatabase.mockImplementation((_name, _version, crudFn) =>
    crudFn({
      transaction: () => ({ objectStore: () => store }),
      close: () => {},
    })
  );
};

beforeEach(() => {
  // CRA sets resetMocks: true, which wipes factory implementations before each test
  deleteFile.mockResolvedValue(undefined);
  deleteAllEpubDataOfKey.mockResolvedValue(undefined);
});

test("deleting a book that is already gone resolves instead of hanging", async () => {
  mockDbWithRecord(undefined);
  await expect(deleteBook({ _id: "ghost" }, "_id")).resolves.toBeUndefined();
  expect(deleteFile).not.toHaveBeenCalled();
  expect(deleteAllEpubDataOfKey).not.toHaveBeenCalled();
});

test("deleting an existing book removes its file and reading data", async () => {
  mockDbWithRecord({ _id: "book-1", fileId: "file-1" });
  await expect(
    deleteBook({ _id: "book-1" }, "_id", true)
  ).resolves.toBeUndefined();
  expect(deleteFile).toHaveBeenCalledWith("file-1");
  expect(deleteAllEpubDataOfKey).toHaveBeenCalledWith({
    entryId: "book-1",
  });
});

test("a book whose file deletion fails rejects instead of hanging", async () => {
  mockDbWithRecord({ _id: "book-1", fileId: "file-1" });
  deleteFile.mockRejectedValue(new Error("file delete failed"));
  await expect(
    deleteBook({ _id: "book-1" }, "_id", true)
  ).rejects.toThrow("file delete failed");
});
