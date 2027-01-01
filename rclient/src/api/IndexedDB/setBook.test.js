import { setBook } from "./Books";
import { openDatabase } from "./common";
import { handleSimpleRequest } from "../Axios";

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
