import {
  getEpubData,
  putEpubData,
  syncEpubDataWithCloud,
  syncMultipleToCloud,
} from "./epubData";
import { handleSimpleRequest } from "../Axios";
import * as common from "./common";

// jsdom 16 (jest-environment-jsdom@27) has no structuredClone; sync payloads are JSON-safe
if (typeof structuredClone === "undefined") {
  global.structuredClone = (value) => JSON.parse(JSON.stringify(value));
}

jest.mock("../Axios", () => ({
  handleSimpleRequest: jest.fn(() => Promise.resolve({})),
}));

jest.mock("./common", () => {
  const store = new Map();
  const asyncRequest = (result) => {
    const request = {};
    setTimeout(() => {
      if (request.onsuccess) {
        request.onsuccess({ target: { result } });
      }
    }, 0);
    return request;
  };
  const entriesWith = (predicate) =>
    [...store.entries()]
      .filter(([, value]) => predicate(value))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const cursorFor = (entries) => {
    const request = {};
    let index = 0;
    const advance = () => {
      if (index >= entries.length) {
        setTimeout(() => {
          if (request.onsuccess) {
            request.onsuccess({ target: { result: null } });
          }
        }, 0);
        return;
      }
      const [key, value] = entries[index];
      index += 1;
      const cursor = {
        key,
        value,
        delete: () => {
          store.delete(key);
          return asyncRequest(undefined);
        },
        continue: () => advance(),
      };
      setTimeout(() => {
        if (request.onsuccess) {
          request.onsuccess({ target: { result: cursor } });
        }
      }, 0);
    };
    setTimeout(advance, 0);
    return request;
  };
  const indexed = (name, value) =>
    entriesWith((entry) =>
      name === "entryId"
        ? entry.entryId === value
        : name === "_lastUpdated"
          ? entry._lastUpdated !== undefined
          : true
    );
  return {
    __store: store,
    getUserDB: () => "userTest",
    openDatabase: (_name, _version, crudFn) =>
      crudFn({
        close() {},
        transaction: () => ({
          objectStore: () => ({
            get: (key) => asyncRequest(store.get(key)),
            put: (value) => {
              store.set(value.key, value);
              return asyncRequest(value.key);
            },
            delete: (key) => {
              store.delete(key);
              return asyncRequest(undefined);
            },
            openCursor: (key) =>
              cursorFor(store.has(key) ? [[key, store.get(key)]] : []),
            index: (name) => ({
              getAll: (value) =>
                asyncRequest(indexed(name, value).map(([, entry]) => entry)),
              openCursor: (value) => cursorFor(indexed(name, value)),
            }),
          }),
        }),
      }),
  };
});

const cloudPayload = (lastWritten, epubData) => {
  handleSimpleRequest.mockImplementation(
    async (_method, _body, route) =>
      route === "generic/get/all"
        ? { data: { lastWritten, epubData } }
        : {}
  );
};

const postCalls = () =>
  handleSimpleRequest.mock.calls.filter(
    ([, , route]) => route !== "generic/get/all"
  );

beforeEach(() => {
  common.__store.clear();
  handleSimpleRequest.mockClear();
  handleSimpleRequest.mockImplementation(() => Promise.resolve({}));
  localStorage.setItem("isLoggedIn", "true");
});

afterEach(() => {
  localStorage.clear();
});

test("putEpubData of display options writes locally without any cloud request", async () => {
  await putEpubData(
    {
      key: "epubGlobalDisplayOptions",
      displayOptions: { view: "scroll", showHighlights: false },
    },
    true
  );
  const record = await getEpubData("epubGlobalDisplayOptions");
  expect(record.displayOptions.view).toBe("scroll");
  expect(record.displayOptions.showHighlights).toBe(false);
  expect(postCalls()).toHaveLength(0);
});

test("putEpubData of formatting still syncs its whitelisted fields", async () => {
  await putEpubData(
    {
      key: "epubGlobalFormatting",
      formatting: { fontFamily: "serif", fontSize: 2 },
    },
    true
  );
  expect(postCalls()).toHaveLength(1);
  const [, payload] = postCalls()[0];
  expect(payload.data[0].formatting).toEqual({ fontFamily: "serif" });
});

test("syncMultipleToCloud drops display options and keeps the other entries", async () => {
  await syncMultipleToCloud([
    { key: "epubGlobalDisplayOptions", displayOptions: { view: "scroll" } },
    {
      key: "epubGlobalFormatting",
      formatting: { fontFamily: "serif", fontSize: 2 },
    },
    { key: "book123", progress: { spine: 1 } },
  ]);
  expect(handleSimpleRequest).toHaveBeenCalledTimes(1);
  const [method, payload, route] = handleSimpleRequest.mock.calls[0];
  expect(method).toBe("POST");
  expect(route).toBe("generic/update/multiple");
  expect(payload.data.map((entry) => entry.key)).toEqual([
    "epubGlobalFormatting",
    "book123",
  ]);
  expect(payload.data[0].formatting).toEqual({ fontFamily: "serif" });
});

test("syncMultipleToCloud makes no cloud request when only display options are pending", async () => {
  await syncMultipleToCloud([
    { key: "epubGlobalDisplayOptions", displayOptions: { view: "scroll" } },
  ]);
  expect(handleSimpleRequest).not.toHaveBeenCalled();
});

test("syncMultipleToCloud filters delete markers for display options", async () => {
  await syncMultipleToCloud([
    { deleted: true, key: "epubGlobalDisplayOptions" },
  ]);
  expect(handleSimpleRequest).not.toHaveBeenCalled();
});

test("sync keeps local display options when the cloud has no record and is newer", async () => {
  common.__store.set("epubGlobalDisplayOptions", {
    key: "epubGlobalDisplayOptions",
    displayOptions: { view: "scroll", showHighlights: false },
    _lastUpdated: 1000,
  });
  common.__store.set("bookOld._lastUpdated", {
    entryId: "bookOld",
    key: "bookOld._lastUpdated",
    _lastUpdated: 500,
  });
  cloudPayload(2000, []);
  await syncEpubDataWithCloud();
  const record = await getEpubData("epubGlobalDisplayOptions");
  expect(record).toBeDefined();
  expect(record.displayOptions.view).toBe("scroll");
  expect(record.displayOptions.showHighlights).toBe(false);
  expect(common.__store.has("bookOld._lastUpdated")).toBe(false);
  expect(postCalls()).toHaveLength(0);
});

test("sync still uploads local book records newer than the cloud last write", async () => {
  common.__store.set("bookNew.progress", {
    key: "bookNew.progress",
    entryId: "bookNew",
    progress: { spine: 2 },
  });
  common.__store.set("bookNew._lastUpdated", {
    entryId: "bookNew",
    key: "bookNew._lastUpdated",
    _lastUpdated: 5000,
  });
  cloudPayload(1000, []);
  await syncEpubDataWithCloud();
  expect(postCalls()).toHaveLength(1);
  const [method, payload, route] = postCalls()[0];
  expect(method).toBe("POST");
  expect(route).toBe("generic/update/multiple");
  expect(payload.data.map((entry) => entry.key)).toContain("bookNew");
  expect(payload.data[0].progress.spine).toBe(2);
});

test("sync still restores a cloud-newer global formatting record", async () => {
  cloudPayload(3000, [
    {
      _id: "epubGlobalFormatting",
      formatting: { fontFamily: "serif" },
      _lastUpdated: 3000,
    },
  ]);
  await syncEpubDataWithCloud();
  const record = await getEpubData("epubGlobalFormatting");
  expect(record.formatting.fontFamily).toBe("serif");
  expect(record.formatting).toHaveProperty("fontSize");
});