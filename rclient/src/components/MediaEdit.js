import * as React from "react";
import { Checkbox, Divider, IconButton, Stack, useMediaQuery } from "@mui/material";
import EditIcon from "@mui/icons-material/Edit";
import DeleteIcon from "@mui/icons-material/Delete";
import { useTheme } from "@emotion/react";
import PropTypes from "prop-types";
import { CreateBook } from "../views/CreateBook";

export const MediaEdit = ({
  mediaObject,
  setOpenEditor,
  setOpenDeleteAlert,
  openEditor,
  setDataObject,
  syncMediaObject,
  selection,
  bookId,
  bookTitle,
}) => {
  const theme = useTheme();
  const greaterThanSmall = useMediaQuery(theme.breakpoints.up("sm"));

  const handleOpenEditor = () => {
    setOpenEditor(true);
  };

  const handleDeleteClick = () => {
    if (selection?.active) {
      selection.onBulkDelete();
      return;
    }
    setOpenDeleteAlert(true);
  };

  return (
    <Stack direction="row" gap={1}>
      <CreateBook
        open={openEditor}
        setOpen={setOpenEditor}
        editBookObject={JSON.parse(JSON.stringify(mediaObject))}
        setDataObject={setDataObject}
        syncMediaObject={syncMediaObject}
        key={mediaObject.id}
      />
      {greaterThanSmall ? <Divider orientation="vertical" flexItem /> : null}
      {selection?.active ? (
        <Checkbox
          checked={selection.selectedIds.has(bookId)}
          onChange={() => selection.onToggle(bookId)}
          inputProps={{
            "aria-label": `Select ${bookTitle ?? "book"}`,
          }}
        />
      ) : null}
      <IconButton
        onClick={handleOpenEditor}
        disabled={Boolean(selection?.active)}
        aria-label="Edit"
      >
        <EditIcon />
      </IconButton>
      <IconButton
        onClick={handleDeleteClick}
        disabled={
          Boolean(selection?.active) &&
          (selection.busy || selection.selectedIds.size === 0)
        }
        aria-label="Delete"
      >
        <DeleteIcon />
      </IconButton>
    </Stack>
  );
};

MediaEdit.propTypes = {
  mediaObject: PropTypes.object.isRequired,
  setOpenEditor: PropTypes.func.isRequired,
  setOpenDeleteAlert: PropTypes.func.isRequired,
  openEditor: PropTypes.bool.isRequired,
  setDataObject: PropTypes.func.isRequired,
  syncMediaObject: PropTypes.func.isRequired,
  selection: PropTypes.object,
  bookId: PropTypes.string,
  bookTitle: PropTypes.string,
};
