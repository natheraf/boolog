import { getEpubData, putCloudEpubData } from "./epubData";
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

const LOCAL_DISPLAY_OPTIONS = {
  showPageNavigator: true,
  showSpineNavigator: true,
  showDividers: true,
  showHighlights: false,
  autoHideHeader: false,
  view: "page",
};

test("cloud restore keeps local displayOptions the remote record lacks", async () => {
  common.__store.set("epubGlobalDisplayOptions", {
    key: "epubGlobalDisplayOptions",
    displayOptions: { ...LOCAL_DISPLAY_OPTIONS },
    _lastUpdated: 100,
  });
  const remoteRecord = {
    key: "epubGlobalDisplayOptions",
    displayOptions: {
      view: "scroll",
      showDividers: false,
    },
    _lastUpdated: 200,
  };

  await putCloudEpubData(remoteRecord, true);

  const saved = await getEpubData("epubGlobalDisplayOptions");
  expect(saved.displayOptions.showHighlights).toBe(false);
  expect(saved.displayOptions.view).toBe("scroll");
  expect(saved.displayOptions.showDividers).toBe(false);
});

test("cloud restore fills displayOptions defaults when no local record exists", async () => {
  const remoteRecord = {
    key: "epubGlobalDisplayOptions",
    displayOptions: { view: "scroll" },
    _lastUpdated: 200,
  };

  await putCloudEpubData(remoteRecord, true);

  const saved = await getEpubData("epubGlobalDisplayOptions");
  expect(saved.displayOptions).toEqual({
    ...defaultDisplayOptions,
    view: "scroll",
  });
});