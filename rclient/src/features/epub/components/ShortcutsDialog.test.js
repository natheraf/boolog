import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { ShortcutsDialog } from "./ShortcutsDialog";

test("lists the reader hotkeys when open", () => {
  render(<ShortcutsDialog open={true} onClose={() => {}} />);
  expect(screen.getByText("Keyboard shortcuts")).toBeInTheDocument();
  expect(screen.getByText(/previous chapter/i)).toBeInTheDocument();
  expect(screen.getByText(/show keyboard shortcuts/i)).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "close" })
  ).toBeInTheDocument();
});

test("closes with the Escape key", () => {
  const onClose = jest.fn();
  render(<ShortcutsDialog open={true} onClose={onClose} />);
  fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(1);
});

test("other keys do not reach document listeners while the dialog is open", () => {
  const onClose = jest.fn();
  const documentKeyDown = jest.fn();
  document.addEventListener("keydown", documentKeyDown);
  render(<ShortcutsDialog open={true} onClose={onClose} />);

  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  fireEvent.keyDown(document.body, { key: "/" });
  expect(documentKeyDown).not.toHaveBeenCalled();
  expect(onClose).not.toHaveBeenCalled();

  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(documentKeyDown).toHaveBeenCalledTimes(1);

  document.removeEventListener("keydown", documentKeyDown);
});