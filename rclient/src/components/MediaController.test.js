import * as React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { createTheme, ThemeProvider } from "@mui/material";

import { AlertsContext } from "../context/Alerts";
import { MediaController } from "./MediaController";

jest.mock("../views/CreateBook", () => ({ CreateBook: () => null }));

const theme = createTheme();

const makeApi = () => ({
  getBook: jest
    .fn()
    .mockResolvedValue({ _id: "book-1", title: "Test Book", status: "Reading" }),
  setBook: jest.fn().mockResolvedValue("book-1"),
  deleteBook: jest.fn(),
});

const makeActionArea = (api, overrides = {}) => ({
  api,
  mediaUniqueIdentifier: ["_id", "xId"],
  orientation: "horizontal",
  inLibrary: true,
  ...overrides,
});

const makeSelection = (overrides = {}) => ({
  active: true,
  selectedIds: new Set(["book-1"]),
  busy: false,
  onToggle: jest.fn(),
  onBulkStatusChange: jest.fn(),
  onBulkDelete: jest.fn(),
  ...overrides,
});

const renderController = async (selection, actionAreaOverrides = {}) => {
  const api = makeApi();
  const setDataObject = jest.fn();
  const addAlert = jest.fn();
  const utils = render(
    <ThemeProvider theme={theme}>
      <AlertsContext.Provider value={{ addAlert }}>
        <MediaController
          dataObject={{
            _id: "book-1",
            title: "Test Book",
            status: "Reading",
            cover_url: null,
          }}
          actionArea={makeActionArea(api, actionAreaOverrides)}
          setDataObject={setDataObject}
          selection={selection}
        />
      </AlertsContext.Provider>
    </ThemeProvider>
  );
  await act(async () => {
    await Promise.resolve();
  });
  return { ...utils, api, setDataObject, addAlert };
};

test("normal mode edits a single book through the API", async () => {
  const { api } = await renderController(undefined);

  expect(
    screen.queryByRole("checkbox", { name: "Select Test Book" })
  ).toBeNull();
  expect(screen.getByRole("button", { name: "Edit" })).toBeEnabled();

  fireEvent.click(screen.getByRole("button", { name: "Paused" }));
  await act(async () => {
    await Promise.resolve();
  });

  expect(api.setBook).toHaveBeenCalledWith(
    expect.objectContaining({ status: "Paused" }),
    "_id"
  );
});

test("normal mode status change asks the library to refresh its grouping", async () => {
  const onBookStatusChanged = jest.fn();
  const { api } = await renderController(undefined, { onBookStatusChanged });

  fireEvent.click(screen.getByRole("button", { name: "Paused" }));
  await act(async () => {
    await Promise.resolve();
  });

  expect(api.setBook).toHaveBeenCalled();
  expect(onBookStatusChanged).toHaveBeenCalledTimes(1);
});

test("normal mode status change failure surfaces an alert", async () => {
  const { api, addAlert } = await renderController(undefined);
  api.setBook.mockRejectedValue(new Error("offline"));

  fireEvent.click(screen.getByRole("button", { name: "Paused" }));
  await act(async () => {
    await Promise.resolve();
  });

  expect(addAlert).toHaveBeenCalledTimes(1);
  expect(addAlert).toHaveBeenCalledWith(
    expect.stringContaining("status"),
    "error"
  );
});

test("selection mode shows the book checkbox and disables Edit", async () => {
  await renderController(makeSelection());
  expect(
    screen.getByRole("checkbox", { name: "Select Test Book" })
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Edit" })).toBeDisabled();
});

test("selection mode moves the whole selection to a status", async () => {
  const selection = makeSelection();
  const { api } = await renderController(selection);

  fireEvent.click(screen.getByRole("button", { name: "Paused" }));

  expect(selection.onBulkStatusChange).toHaveBeenCalledWith("Paused");
  expect(api.setBook).not.toHaveBeenCalled();
});

test("selection mode delete asks for the bulk confirmation, not the per-book one", async () => {
  const selection = makeSelection();
  await renderController(selection);

  fireEvent.click(screen.getByRole("button", { name: "Delete" }));

  expect(selection.onBulkDelete).toHaveBeenCalledTimes(1);
  expect(screen.queryByText("Deleting from library?")).toBeNull();
});

test("selection mode disables status and delete with nothing selected", async () => {
  await renderController(makeSelection({ selectedIds: new Set() }));
  for (const name of ["Reading", "Paused", "Dropped", "Planning", "Finished"]) {
    expect(screen.getByRole("button", { name })).toBeDisabled();
  }
  expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
});

test("selection mode disables status and delete while busy", async () => {
  await renderController(makeSelection({ busy: true }));
  for (const name of ["Reading", "Paused", "Dropped", "Planning", "Finished"]) {
    expect(screen.getByRole("button", { name })).toBeDisabled();
  }
  expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
});

test("selection mode disables actions on cards whose book is not selected", async () => {
  await renderController(makeSelection({ selectedIds: new Set(["other"]) }));
  for (const name of ["Reading", "Paused", "Dropped", "Planning", "Finished"]) {
    expect(screen.getByRole("button", { name })).toBeDisabled();
  }
  expect(screen.getByRole("button", { name: "Delete" })).toBeDisabled();
  expect(
    screen.getByRole("checkbox", { name: "Select Test Book" })
  ).toBeEnabled();
});

test("the action-bar checkbox toggles the book", async () => {
  const selection = makeSelection({ selectedIds: new Set() });
  await renderController(selection);

  fireEvent.click(screen.getByRole("checkbox", { name: "Select Test Book" }));

  expect(selection.onToggle).toHaveBeenCalledWith("book-1");
});
