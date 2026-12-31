import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { SelectionBar } from "./SelectionBar";

const statuses = [
  { status: "Reading", label: "Reading" },
  { status: "Paused", label: "Paused" },
  { status: "Planning", label: "Planning to Read" },
  { status: "Dropped", label: "Dropped" },
  { status: "Finished", label: "Finished" },
];

const renderBar = (overrides = {}) => {
  const handlers = {
    onSelectAll: jest.fn(),
    onInvert: jest.fn(),
    onClear: jest.fn(),
    onStatusChange: jest.fn(),
    onDelete: jest.fn(),
  };
  render(
    <SelectionBar
      selectedCount={3}
      totalCount={5}
      statuses={statuses}
      {...handlers}
      {...overrides}
    />
  );
  return handlers;
};

test("the bar names the selected count", () => {
  renderBar();
  expect(screen.getByText("3 selected")).toBeInTheDocument();
});

test("clear is disabled without a selection", () => {
  renderBar({ selectedCount: 0 });
  expect(screen.getByRole("button", { name: "Clear" })).toBeDisabled();
});

test("select all is disabled when everything is selected", () => {
  renderBar({ selectedCount: 5, totalCount: 5 });
  expect(
    screen.getByRole("button", { name: "Select all" })
  ).toBeDisabled();
});

test("picking a status in the bar moves the selection to it", () => {
  const handlers = renderBar();
  fireEvent.click(
    screen.getByRole("button", { name: "Move selected books to Finished" })
  );
  expect(handlers.onStatusChange).toHaveBeenCalledWith("Finished");
});

test("status and delete actions are disabled without a selection", () => {
  renderBar({ selectedCount: 0 });
  expect(
    screen.getByRole("button", { name: "Move selected books to Finished" })
  ).toBeDisabled();
  expect(screen.getByRole("button", { name: "Delete selected books" })).toBeDisabled();
});

test("everything is disabled while a bulk operation is running", () => {
  renderBar({ busy: true });
  for (const name of ["Select all", "Invert", "Clear"]) {
    expect(screen.getByRole("button", { name })).toBeDisabled();
  }
  expect(
    screen.getByRole("button", { name: "Move selected books to Finished" })
  ).toBeDisabled();
});

test("confirming the delete dialog names the count and the consequence", () => {
  const handlers = renderBar();
  fireEvent.click(screen.getByRole("button", { name: "Delete selected books" }));

  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("Delete 3 books?");
  expect(dialog).toHaveTextContent(
    "This destroys their reading data, annotations, and files."
  );

  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(handlers.onDelete).toHaveBeenCalledTimes(1);
});

test("cancelling the delete dialog keeps the books", () => {
  const handlers = renderBar();
  fireEvent.click(screen.getByRole("button", { name: "Delete selected books" }));
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(handlers.onDelete).not.toHaveBeenCalled();
});

test("the singular delete dialog matches a single book", () => {
  renderBar({ selectedCount: 1 });
  fireEvent.click(screen.getByRole("button", { name: "Delete selected books" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("Delete 1 book?");
});

test("extra actions plug into the right side of the bar", () => {
  renderBar({
    extraActions: <button type="button">Export selected</button>,
  });
  expect(
    screen.getByRole("button", { name: "Export selected" })
  ).toBeInTheDocument();
});