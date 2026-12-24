import * as React from "react";
import PropTypes from "prop-types";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableRow,
  Typography,
} from "@mui/material";
import CloseIcon from "@mui/icons-material/Close";

const shortcutSections = [
  {
    title: "Navigate",
    shortcuts: [
      {
        keys: "Ctrl/Cmd + ←",
        description: "Start of the current part, or the previous chapter",
      },
      { keys: "Ctrl/Cmd + →", description: "Next chapter" },
      {
        keys: "Shift + ←",
        description: "Start of the current part, or the end of the previous part",
      },
      {
        keys: "Shift + →",
        description: "End of the current part, or the start of the next part",
      },
    ],
  },
  {
    title: "Paged view",
    shortcuts: [
      { keys: "← or Page Up", description: "Previous page" },
      { keys: "→ or Page Down", description: "Next page" },
    ],
  },
  {
    title: "Scroll view",
    shortcuts: [
      {
        keys: "↑, ↓, Page Up or Page Down",
        description: "Scroll up and down",
      },
      {
        keys: "← or →",
        description: "Scroll up and down by most of a screen",
      },
    ],
  },
  {
    title: "Annotation menu",
    shortcuts: [
      {
        keys: "Ctrl/Cmd + C",
        description: "Copy highlighted text when nothing is selected",
      },
    ],
  },
  {
    title: "General",
    shortcuts: [
      { keys: "/ or ?", description: "Show keyboard shortcuts" },
      { keys: "Esc", description: "Close dialog, or exit the reader" },
    ],
  },
];

const keyCellSx = {
  fontFamily: "monospace",
  whiteSpace: "nowrap",
  border: "none",
  width: "1%",
};

export const ShortcutsDialog = ({ open, onClose }) => {
  React.useEffect(() => {
    if (open === false) {
      return undefined;
    }
    // The reader's key handlers listen on document in the bubble phase.
    // Stopping every other key here, in the capture phase, keeps them idle
    // while this dialog is open. Escape and Tab pass through to MUI's modal
    // handling: Escape closes this dialog (the topmost modal), Tab keeps
    // focus trapped inside it.
    const handleOnKeyDownCapture = (event) => {
      if (event.key === "Escape" || event.key === "Tab") {
        return;
      }
      event.stopPropagation();
    };
    document.addEventListener("keydown", handleOnKeyDownCapture, true);
    return () =>
      document.removeEventListener("keydown", handleOnKeyDownCapture, true);
  }, [open]);

  return (
    <Dialog
      open={open}
      onClose={onClose}
      aria-labelledby="shortcuts-dialog-title"
    >
      <DialogTitle id="shortcuts-dialog-title">
        <Stack direction="row" alignItems="center" justifyContent="space-between">
          <Typography variant="h6">Keyboard shortcuts</Typography>
          <IconButton onClick={onClose} aria-label="close">
            <CloseIcon />
          </IconButton>
        </Stack>
      </DialogTitle>
      <DialogContent dividers={true}>
        {shortcutSections.map((section) => (
          <Stack key={section.title} spacing={1} sx={{ mb: 2 }}>
            <Typography variant="subtitle1">{section.title}</Typography>
            <Table size="small" aria-label={section.title}>
              <TableBody>
                {section.shortcuts.map((shortcut) => (
                  <TableRow key={shortcut.keys}>
                    <TableCell sx={keyCellSx}>{shortcut.keys}</TableCell>
                    <TableCell sx={{ border: "none" }}>
                      {shortcut.description}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Stack>
        ))}
      </DialogContent>
    </Dialog>
  );
};

ShortcutsDialog.propTypes = {
  open: PropTypes.bool.isRequired,
  onClose: PropTypes.func.isRequired,
};