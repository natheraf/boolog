import {
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
} from "@mui/material";
import PropTypes from "prop-types";

export const DeleteMediaDialog = ({
  openDeleteAlert,
  setOpenDeleteAlert,
  actionArea,
  mediaObject,
}) => {
  return (
    <Dialog
      open={openDeleteAlert}
      onClose={() => setOpenDeleteAlert(false)}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault();
          setOpenDeleteAlert(false);
        }
      }}
      aria-labelledby="delete-entry"
      aria-describedby="delete-this-media-from-library"
    >
      <DialogTitle>Deleting from library?</DialogTitle>
      <DialogContent>
        <DialogContentText>
          Deleting this from your library will immediately destroy all data
          relating to this entry.
        </DialogContentText>
        <br />
        <DialogContentText>
          Please consider setting item as dropped instead of deleting.
        </DialogContentText>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={() => setOpenDeleteAlert(false)} autoFocus>
          Cancel
        </Button>
        <Button
          color="error"
          onClick={() => {
            setOpenDeleteAlert(false);
            actionArea.api
              .deleteBook(mediaObject, actionArea.mediaUniqueIdentifier)
              .then(() => {
                actionArea.onBookDeleted?.();
              });
          }}
        >
          Confirm
        </Button>
      </DialogActions>
    </Dialog>
  );
};

DeleteMediaDialog.propTypes = {
  mediaObject: PropTypes.object.isRequired,
  actionArea: PropTypes.object.isRequired,
  openDeleteAlert: PropTypes.bool.isRequired,
  setOpenDeleteAlert: PropTypes.func.isRequired,
};
