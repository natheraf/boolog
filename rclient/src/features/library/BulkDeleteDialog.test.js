import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { BulkDeleteDialog } from "./BulkDeleteDialog";

const renderDialog = (overrides = {}) => {
  const handlers = {
    onClose: jest.fn(),
    onConfirm: jest.fn(),
  };
  render(
    <BulkDeleteDialog open selectedCount={3} {...handlers} {...overrides} />
  );
  return handlers;
};

test("the dialog names the selected count and the consequence", () => {
  renderDialog();
  const dialog = screen.getByRole("dialog");
  expect(dialog).toHaveTextContent("Delete 3 books?");
  expect(dialog).toHaveTextContent(
    "This destroys their reading data, annotations, and files."
  );
});

test("the singular dialog matches a single book", () => {
  renderDialog({ selectedCount: 1 });
  expect(screen.getByRole("dialog")).toHaveTextContent("Delete 1 book?");
});

test("cancelling closes the dialog without confirming", () => {
  const handlers = renderDialog();
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(handlers.onClose).toHaveBeenCalledTimes(1);
  expect(handlers.onConfirm).not.toHaveBeenCalled();
});

test("confirming closes the dialog and runs the bulk delete", () => {
  const handlers = renderDialog();
  fireEvent.click(screen.getByRole("button", { name: "Delete" }));
  expect(handlers.onClose).toHaveBeenCalledTimes(1);
  expect(handlers.onConfirm).toHaveBeenCalledTimes(1);
});

