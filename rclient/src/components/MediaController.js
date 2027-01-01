import { Box, Grid, useMediaQuery } from "@mui/material";
import * as React from "react";
import { DeleteMediaDialog } from "./DeleteMediaDialog";
import { useTheme } from "@emotion/react";
import { MediaStatus } from "./MediaStatus";
import { MediaEdit } from "./MediaEdit";
import { AlertsContext } from "../context/Alerts";

export const MediaController = ({
  dataObject,
  actionArea,
  setDataObject,
  selection,
}) => {
  const theme = useTheme();
  const addAlert = React.useContext(AlertsContext).addAlert;
  const [mediaObject, setMediaObject] = React.useState({ status: null });
  const [openDeleteAlert, setOpenDeleteAlert] = React.useState(false);
  const [openEditor, setOpenEditor] = React.useState(false);
  const greaterThanSmall = useMediaQuery(theme.breakpoints.up("sm"));
  const actionsDisabled =
    Boolean(selection?.active) &&
    (selection.busy || !selection.selectedIds.has(dataObject._id));

  const handleStatusOnChange = (event, value) => {
    if (value === null) {
      return;
    }
    if (selection?.active) {
      selection.onBulkStatusChange(value);
      return;
    }
    mediaObject.status = value;
    actionArea.api
      .setBook(mediaObject, "_id")
      .then((id) => {
        mediaObject._id = id;
        syncMediaObject();
        actionArea.onBookStatusChanged?.();
      })
      .catch((error) => {
        console.log(error);
        addAlert("Could not update the status of this book.", "error");
      });
  };

  /**
   * @todo refactor so fallback from id to alternative identifications is not unreadable
   */
  const syncMediaObject = () => {
    const firstId = actionArea.mediaUniqueIdentifier[0];
    actionArea.api
      .getBook(
        firstId,
        Array.isArray(dataObject[firstId])
          ? dataObject[firstId]?.[0]
          : dataObject[firstId]
      )
      .then((res) => {
        setMediaObject(() => {
          return res ?? structuredClone(dataObject);
        });
      })
      .catch((error) => {
        if (
          error.message !== "value cannot be empty or undefined if key isn't"
        ) {
          return console.log(error);
        }
        const secondId = actionArea.mediaUniqueIdentifier[1];
        actionArea.api
          .getBook(
            secondId,
            Array.isArray(dataObject[secondId])
              ? dataObject[secondId]?.[0]
              : dataObject[secondId]
          )
          .then((res) => {
            setMediaObject(() => {
              return res ?? structuredClone(dataObject);
            });
          })
          .catch((error) => {
            console.log(error);
          });
      });
  };

  React.useEffect(() => {
    syncMediaObject();
  }, []);

  return (
    <Box>
      <DeleteMediaDialog
        openDeleteAlert={openDeleteAlert}
        setOpenDeleteAlert={setOpenDeleteAlert}
        actionArea={actionArea}
        mediaObject={mediaObject}
      />
      <Grid
        container
        direction={greaterThanSmall ? "row" : "column"}
        justifyContent={"center"}
        alignItems={"center"}
        p={1}
        gap={1}
      >
        <MediaStatus
          value={selection?.active ? null : mediaObject.status}
          handleStatusOnChange={handleStatusOnChange}
          orientation={actionArea.orientation}
          disabled={actionsDisabled}
        />
        {actionArea.inLibrary ? (
          <MediaEdit
            mediaObject={mediaObject}
            setOpenEditor={setOpenEditor}
            setOpenDeleteAlert={setOpenDeleteAlert}
            openEditor={openEditor}
            setDataObject={setDataObject}
            syncMediaObject={syncMediaObject}
            selection={selection}
            actionsDisabled={actionsDisabled}
            bookId={dataObject._id}
            bookTitle={dataObject.title}
          />
        ) : null}
      </Grid>
    </Box>
  );
};
