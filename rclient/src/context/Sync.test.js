import * as React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import { Sync } from "./Sync";
import { UserInfoContext } from "./UserInfo";
import { AlertsContext } from "./Alerts";
import * as Books from "../api/IndexedDB/Books";
import * as Files from "../api/IndexedDB/Files";
import * as epubDataModule from "../api/IndexedDB/epubData";
import { runSessionSync } from "../features/sync/sessionSync";

jest.mock("./UserInfo", () => ({
  UserInfoContext: require("react").createContext(null),
}));
jest.mock("./Alerts", () => ({
  AlertsContext: require("react").createContext({ addAlert: () => {} }),
}));
jest.mock("../api/Axios", () => ({
  handleSimpleRequest: jest.fn(() => Promise.resolve({ data: {} })),
}));
jest.mock("../api/IndexedDB/Books", () => ({
  deleteBook: jest.fn(() => Promise.resolve()),
  getAllBooks: jest.fn(() => Promise.resolve([])),
  setBook: jest.fn(() => Promise.resolve()),
  syncMultipleToCloud: jest.fn(() =>
    Promise.resolve({ data: { results: { stale: 0, errors: [] } } })
  ),
}));
jest.mock("../api/IndexedDB/Users", () => ({
  updateLastSynced: jest.fn(() => Promise.resolve()),
}));
jest.mock("../api/IndexedDB/epubData", () => ({
  syncEpubDataWithCloud: jest.fn(() => Promise.resolve()),
}));
jest.mock("../api/IndexedDB/Files", () => ({
  getAllFiles: jest.fn(() => Promise.resolve([])),
  trimFiles: jest.fn(() => Promise.resolve()),
}));
jest.mock("../api/drive", () => ({
  getOne: jest.fn(() => Promise.resolve()),
  listFiles: jest.fn(() => Promise.resolve({ data: { list: { files: [] } } })),
  sendOne: jest.fn(() => Promise.resolve()),
  trimDriveFiles: jest.fn(() => Promise.resolve(new Map())),
}));
jest.mock("../features/sync/sessionSync", () => ({
  runSessionSync: jest.fn(() => Promise.resolve({ ok: true })),
}));
jest.mock("../features/loading/Loading", () => ({
  Loading: () =>
    require("react").createElement("div", null, "sync-in-progress"),
}));

const addAlert = jest.fn();

// Each call builds a fresh context object, like a real UserInfo re-render:
// identity changes even when the login state has not.
const syncTree = (isLoggedIn) => (
  <UserInfoContext.Provider
    value={{
      isLoggedIn: () => isLoggedIn,
      refreshAndIsLoggedIn: () => Promise.resolve(isLoggedIn),
      handleLogout: () => {},
      nuke: () => {},
    }}
  >
    <AlertsContext.Provider value={{ addAlert }}>
      <Sync>
        <div>app-children</div>
      </Sync>
    </AlertsContext.Provider>
  </UserInfoContext.Provider>
);

beforeEach(() => {
  jest.clearAllMocks();
  localStorage.clear();
  // react-scripts runs jest with resetMocks: true, so factory implementations
  // are wiped before each test; restore the ones the Sync effect calls.
  runSessionSync.mockImplementation(() => Promise.resolve({ ok: true }));
  Files.trimFiles.mockImplementation(() => Promise.resolve());
});

test("logged out on mount: no session sync, children render, local trim runs", async () => {
  render(syncTree(false));
  expect(screen.getByText("app-children")).toBeInTheDocument();
  expect(runSessionSync).not.toHaveBeenCalled();
  await waitFor(() => expect(Files.trimFiles).toHaveBeenCalled());
});

test("logged in on mount: the session syncs and children render after it settles", async () => {
  render(syncTree(true));
  expect(runSessionSync).toHaveBeenCalledTimes(1);
  expect(await screen.findByText("app-children")).toBeInTheDocument();
});

test("a pending sync holds the loading screen instead of the app", async () => {
  let resolveSync;
  runSessionSync.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        resolveSync = resolve;
      })
  );
  render(syncTree(true));
  expect(screen.getByText("sync-in-progress")).toBeInTheDocument();
  expect(screen.queryByText("app-children")).not.toBeInTheDocument();
  resolveSync({ ok: true });
  expect(await screen.findByText("app-children")).toBeInTheDocument();
});

test("re-renders in the same login session do not sync twice", async () => {
  const { rerender } = render(syncTree(true));
  rerender(syncTree(true));
  rerender(syncTree(true));
  expect(runSessionSync).toHaveBeenCalledTimes(1);
});

test("SPA login after mount triggers the sync, and a later re-login triggers it again", async () => {
  const { rerender } = render(syncTree(false));
  expect(runSessionSync).not.toHaveBeenCalled();

  // SPA login: UserInfo flips state without a page reload.
  rerender(syncTree(true));
  expect(runSessionSync).toHaveBeenCalledTimes(1);
  expect(await screen.findByText("app-children")).toBeInTheDocument();

  // Re-renders while still logged in do not re-run.
  rerender(syncTree(true));
  expect(runSessionSync).toHaveBeenCalledTimes(1);

  // Logout clears the session guard...
  rerender(syncTree(false));
  expect(runSessionSync).toHaveBeenCalledTimes(1);

  // ...so the next login syncs again.
  rerender(syncTree(true));
  expect(runSessionSync).toHaveBeenCalledTimes(2);
});

test("StrictMode double-invocation still syncs a session only once", async () => {
  render(
    <React.StrictMode>{syncTree(true)}</React.StrictMode>
  );
  expect(runSessionSync).toHaveBeenCalledTimes(1);
});

test("book deps are wired local-only so a synced book never re-pushes itself", async () => {
  render(syncTree(true));
  await waitFor(() => expect(runSessionSync).toHaveBeenCalledTimes(1));
  const deps = runSessionSync.mock.calls[0][0];
  const book = { _id: "book-1", shelf: "books", _lastUpdated: 100 };
  await deps.setBook(book);
  await deps.deleteBook(book);
  expect(Books.setBook).toHaveBeenCalledWith(book, "_id", true);
  expect(Books.deleteBook).toHaveBeenCalledWith(book, "_id", true);
  expect(deps.syncEpubData).toBe(epubDataModule.syncEpubDataWithCloud);
  expect(deps.pushBooks).toBe(Books.syncMultipleToCloud);
  expect(typeof deps.fetchBookSnapshot).toBe("function");
  expect(typeof deps.markSynced).toBe("function");
});