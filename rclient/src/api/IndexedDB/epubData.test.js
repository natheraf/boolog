import { getEpubData, putEpubData } from "./epubData";
import { defaultDisplayOptions } from "../Local";
import * as common from "./common";

jest.mock("../Axios", () => ({
  handleSimpleRequest: jest.fn(() => Promise.resolve({})),
}));

jest.mock("./common", () => {
  const store = new Map();
  const requestWith = (result) => {
    const request = {};
    setTimeout(() => {
      if (request.onsuccess) {
        request.onsuccess({ target: { result } });
      }
    }, 0);
    return request;
  };
  return {
    __store: store,
    getUserDB: () => "userTest",
    openDatabase: (_name, _version, crudFn) =>
      crudFn({
        close() {},
        transaction: () => ({
          objectStore: () => ({
            get: (key) => requestWith(store.get(key)),
            put: (value) => {
              store.set(value.key, value);
              return requestWith(value.key);
            },
          }),
        }),
      }),
  };
});

beforeEach(() => {
  common.__store.clear();
});

test("putEpubData persists display options without the session-only showHighlights key", async () => {
  await putEpubData(
    {
      key: "epubGlobalDisplayOptions",
      displayOptions: {
        ...defaultDisplayOptions,
        showHighlights: false,
        view: "scroll",
        showDividers: false,
      },
    },
    true,
    true
  );
  const record = await getEpubData("epubGlobalDisplayOptions");
  expect(record.displayOptions.showHighlights).toBeUndefined();
  expect(record.displayOptions.view).toBe("scroll");
  expect(record.displayOptions.showDividers).toBe(false);
});

test("putEpubData leaves other global records untouched", async () => {
  await putEpubData(
    { key: "epubGlobalFormatting", formatting: { fontFamily: "serif" } },
    true,
    true
  );
  const record = await getEpubData("epubGlobalFormatting");
  expect(record.formatting.fontFamily).toBe("serif");
});