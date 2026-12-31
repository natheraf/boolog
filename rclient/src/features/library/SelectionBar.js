import * as React from "react";
import PropTypes from "prop-types";
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Paper,
  Stack,
  Tooltip,
  ToggleButton,
  ToggleButtonGroup,
  Typography,
} from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";

export const SelectionBar = ({
  selectedCount,
  totalCount,
  statuses,
  onSelectAll,
  onInvert,
  onClear,
  onStatusChange,
  onDelete,
  busy,
  extraActions,
}) => {
  const [openDeleteDialog, setOpenDeleteDialog] = React.useState(false);

  const handleStatusChange = (_event, value) => {
    if (value !== null) {
      onStatusChange(value);
    }
  };

  const confirmDelete = () => {
    setOpenDeleteDialog(false);
    onDelete();
  };

  const noSelection = busy || selectedCount === 0;

  return (
    <>
      <Paper
        elevation={8}
        sx={{
          position: "fixed",
          bottom: 0,
          left: 0,
          right: 0,
          zIndex: 1029,
          borderRadius: 0,
          px: 2,
          py: 1,
        }}
      >
        <Stack
          direction="row"
          alignItems="center"
          spacing={1}
          useFlexGap
          sx={{ flexWrap: "wrap" }}
        >
          <Typography variant="subtitle1" sx={{ mr: 1 }} aria-live="polite">
            {selectedCount} selected
          </Typography>
          <Button
            size="small"
            onClick={onSelectAll}
            disabled={busy || selectedCount === totalCount}
          >
            Select all
          </Button>
          <Button
            size="small"
            onClick={onInvert}
            disabled={busy || totalCount === 0}
          >
            Invert
          </Button>
          <Button
            size="small"
            onClick={onClear}
            disabled={noSelection}
          >
            Clear
          </Button>
          <Box
            sx={{
              borderLeft: (theme) => `1px solid ${theme.palette.divider}`,
              height: 30,
              mx: 1,
            }}
            aria-hidden="true"
          />
          <ToggleButtonGroup
            value={null}
            exclusive
            onChange={handleStatusChange}
            aria-label="Move selected books to status"
          >
            {statuses.map((status) => (
              <Tooltip
                key={status.status}
                title={`Move to ${status.label}`}
                enterDelay={500}
              >
                <ToggleButton
                  value={status.status}
                  disabled={noSelection}
                  aria-label={`Move selected books to ${status.label}`}
                >
                  {status.labelIcon}
                </ToggleButton>
              </Tooltip>
            ))}
          </ToggleButtonGroup>
          <Tooltip title="Delete selected books" enterDelay={500}>
            <span>
              <IconButton
                color="error"
                onClick={() => setOpenDeleteDialog(true)}
                disabled={noSelection}
                aria-label="Delete selected books"
              >
                <DeleteIcon />
              </IconButton>
            </span>
          </Tooltip>
          <Box sx={{ ml: "auto" }}>{extraActions}</Box>
        </Stack>
      </Paper>
      <Dialog
        open={openDeleteDialog}
        onClose={() => setOpenDeleteDialog(false)}
        aria-labelledby="bulk-delete-title"
        aria-describedby="bulk-delete-description"
      >
        <DialogTitle id="bulk-delete-title">
          {`Delete ${selectedCount} ${selectedCount === 1 ? "book" : "books"}?`}
        </DialogTitle>
        <DialogContent>
          <DialogContentText id="bulk-delete-description">
            This destroys their reading data, annotations, and files.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpenDeleteDialog(false)} autoFocus>
            Cancel
          </Button>
          <Button color="error" onClick={confirmDelete}>
            Delete
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
};

SelectionBar.propTypes = {
  selectedCount: PropTypes.number.isRequired,
  totalCount: PropTypes.number.isRequired,
  statuses: PropTypes.arrayOf(
    PropTypes.shape({
      status: PropTypes.string.isRequired,
      label: PropTypes.string.isRequired,
      labelIcon: PropTypes.node,
    })
  ).isRequired,
  onSelectAll: PropTypes.func.isRequired,
  onInvert: PropTypes.func.isRequired,
  onClear: PropTypes.func.isRequired,
  onStatusChange: PropTypes.func.isRequired,
  onDelete: PropTypes.func.isRequired,
  busy: PropTypes.bool,
  extraActions: PropTypes.node,
};