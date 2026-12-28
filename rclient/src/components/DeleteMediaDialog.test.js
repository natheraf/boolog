import * as React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { DeleteMediaDialog } from "./DeleteMediaDialog";

const renderDialog = (actionArea) =>
  render(
    <DeleteMediaDialog
      openDeleteAlert={true}
      setOpenDeleteAlert={() => {}}
      actionArea={actionArea}
      mediaObject={{ _id: 1, status: "Reading" }}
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