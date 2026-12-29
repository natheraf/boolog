import * as React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DeleteMediaDialog } from "./DeleteMediaDialog";

const renderDialog = (actionArea, overrides = {}) =>
  render(
    <DeleteMediaDialog
      openDeleteAlert={true}
      setOpenDeleteAlert={() => {}}
      actionArea={actionArea}
      mediaObject={{ _id: 1, status: "Reading" }}
      {...overrides}
    />
  );

test("refreshes the library after a book is deleted", async () => {
  const onBookDeleted = jest.fn();
  const deleteBook = jest.fn().mockResolvedValue(undefined);
  renderDialog({
    api: { deleteBook },
    mediaUniqueIdentifier: ["_id", "xId"],
    onBookDeleted,
  });

  fireEvent.click(screen.getByRole("button", { name: /confirm/i }));

  await waitFor(() => expect(onBookDeleted).toHaveBeenCalledTimes(1));
  expect(deleteBook).toHaveBeenCalledWith(
    { _id: 1, status: "Reading" },
    ["_id", "xId"]
  );
});

test("Enter cancels the dialog instead of deleting", () => {
  const setOpenDeleteAlert = jest.fn();
  const deleteBook = jest.fn();
  renderDialog(
    {
      api: { deleteBook },
      mediaUniqueIdentifier: ["_id", "xId"],
      onBookDeleted: jest.fn(),
    },
    { setOpenDeleteAlert }
  );

  const dialog = screen.getByRole("dialog");
  expect(fireEvent.keyDown(dialog, { key: "Enter" })).toBe(false);
  expect(setOpenDeleteAlert).toHaveBeenCalledWith(false);

  fireEvent.keyDown(screen.getByRole("button", { name: /confirm/i }), {
    key: "Enter",
  });
  expect(deleteBook).not.toHaveBeenCalled();
});