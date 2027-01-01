import * as React from "react";
import PropTypes from "prop-types";
import { useTheme } from "@emotion/react";
import { Link } from "react-router-dom";

import { Box, Grid, Paper, Stack, Typography } from "@mui/material";

import { MediaController } from "./MediaController";
import { coercePublishYear } from "../features/library/publishYear";

import LinkIcon from "@mui/icons-material/Link";
import BookIcon from "@mui/icons-material/Book";

const LONG_PRESS_MS = 500;
const LONG_PRESS_MOVE_TOLERANCE_PX = 10;

export const TileCard = ({ data, keysData, actionArea, selection }) => {
  const theme = useTheme();
  const [dataObject, setDataObject] = React.useState(data);
  const [syncedSource, setSyncedSource] = React.useState(data);
  if (syncedSource !== data) {
    setSyncedSource(data);
    setDataObject(data);
  }
  const longPressTimer = React.useRef(null);
  const longPressFired = React.useRef(false);
  const touchStartPoint = React.useRef(null);
  const isSelected =
    selection?.active && selection.selectedIds.has(dataObject._id);

  const isDisplayable = (value) =>
    (typeof value === "string" && value.trim() !== "") ||
    (typeof value === "number" && Number.isFinite(value));

  const printArray = (arr) => {
    const entries = arr.filter(isDisplayable);
    if (entries.length === 0) {
      return null;
    }
    return (
      entries.slice(0, Math.min(2, entries.length - 1)).join(", ") +
      (entries.length > 1 ? " and " : "") +
      (entries.length < 4
        ? entries[entries.length - 1]
        : entries.length - 3 + " other" + (entries.length - 3 > 1 ? "s" : ""))
    );
  };

  const displayValue = (key, value) => {
    if (key === "publish_year") {
      return coercePublishYear(value);
    }
    if (Array.isArray(value)) {
      return printArray(value);
    }
    return isDisplayable(value) ? value : null;
  };

  const handleImageOnClick = (id, value) => {
    if (value && actionArea?.imageOnClickKey && actionArea?.imageOnClick) {
      actionArea.imageOnClick(id, value);
    }
  };

  const clearLongPress = () => {
    if (longPressTimer.current !== null) {
      clearTimeout(longPressTimer.current);
      longPressTimer.current = null;
    }
  };

  React.useEffect(() => clearLongPress, []);

  const handleTouchStart = (event) => {
    if (!event.currentTarget.contains(event.target)) {
      return;
    }
    longPressFired.current = false;
    if (selection === undefined || selection.active) {
      return;
    }
    if (
      event.target.closest(
        "button, a, input, select, textarea, [role='button']"
      )
    ) {
      return;
    }
    const touch = event.touches[0];
    touchStartPoint.current = { x: touch.clientX, y: touch.clientY };
    clearLongPress();
    longPressTimer.current = setTimeout(() => {
      longPressFired.current = true;
      selection.onLongPress();
    }, LONG_PRESS_MS);
  };

  const handleTouchMove = (event) => {
    if (touchStartPoint.current === null) {
      return;
    }
    const touch = event.touches[0];
    const moved = Math.hypot(
      touch.clientX - touchStartPoint.current.x,
      touch.clientY - touchStartPoint.current.y
    );
    if (moved > LONG_PRESS_MOVE_TOLERANCE_PX) {
      clearLongPress();
      touchStartPoint.current = null;
    }
  };

  const handleTouchEnd = () => {
    clearLongPress();
    touchStartPoint.current = null;
  };

  const handleContainerClick = () => {
    if (longPressFired.current) {
      longPressFired.current = false;
      return;
    }
    if (selection?.active) {
      selection.onToggle(dataObject._id);
    }
  };

  const handleCoverClick = () => {
    if (longPressFired.current || selection?.active) {
      return;
    }
    handleImageOnClick(
      dataObject._id,
      dataObject?.[actionArea?.imageOnClickKey]
    );
  };

  return (
    <Grid
      container
      direction={"row"}
      justifyContent={"space-evenly"}
      alignItems={"center"}
      gap={2}
      onClick={handleContainerClick}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onContextMenu={(event) => {
        if (longPressTimer.current !== null) {
          event.preventDefault();
        }
      }}
      sx={
        selection === undefined || !selection.active
          ? undefined
          : {
              cursor: "pointer",
              WebkitUserSelect: "none",
              userSelect: "none",
              WebkitTouchCallout: "none",
            }
      }
    >
      <Grid item sx={{ width: "25%" }}>
        <Box
          sx={{
            position: "relative",
            cursor: dataObject?.[actionArea?.imageOnClickKey]
              ? "pointer"
              : "inherit",
          }}
          onClick={handleCoverClick}
        >
          <Box
            component="img"
            src={dataObject.cover_url}
            alt={`cover for ${dataObject.title}`}
            sx={{
              borderRadius: "5px",
              objectFit: "cover",
              width: "100%",
              height: "100%",
              wordWrap: "break-word",
              display: "block",
            }}
          />
          {dataObject?.fileId ? (
            <Box
              sx={{
                position: "absolute",
                top: 0,
              }}
            >
              <BookIcon sx={{ mixBlendMode: "difference" }} htmlColor="white" />
            </Box>
          ) : null}
        </Box>
      </Grid>
      <Grid
        item
        sx={{
          height: "100%",
          width: "60%",
        }}
      >
        <Stack spacing={1}>
          {keysData.map((obj) => {
            const value = displayValue(obj.key, dataObject[obj.key]);
            if (value === null) {
              return null;
            }
            return obj.key === "title" &&
              !selection?.active &&
              dataObject.read_link !== undefined &&
              dataObject.read_link.length > 0 ? (
              <Typography
                key={obj.key}
                variant={obj.variant}
                sx={{
                  wordBreak: "break-word",
                  textWrap: "pretty",
                  textDecoration: "none",
                  color: theme.palette.text.primary,
                }}
                component={Link}
                to={dataObject.read_link}
                target="_blank"
              >
                <LinkIcon />
                {`${obj.label} ${value}`}
              </Typography>
            ) : (
              <Typography
                key={obj.key}
                variant={obj.variant}
                sx={{
                  wordBreak: "break-word",
                  textWrap: "pretty",
                }}
              >{`${obj.label} ${value}`}</Typography>
            );
          })}
        </Stack>
      </Grid>
      {actionArea ? (
        <Paper
          elevation={0}
          onClick={(event) => event.stopPropagation()}
          sx={{
            ...(actionArea.orientation === "horizontal"
              ? { width: "100%" }
              : {}),
            ...(isSelected
              ? {
                  bgcolor:
                    theme.palette.mode === "dark"
                      ? theme.palette.secondary.dark
                      : theme.palette.secondary.light,
                }
              : {}),
          }}
        >
          <MediaController
            dataObject={dataObject}
            actionArea={actionArea}
            setDataObject={setDataObject}
            selection={selection}
          />
        </Paper>
      ) : null}
    </Grid>
  );
};

TileCard.propTypes = {
  data: PropTypes.object.isRequired,
  keysData: PropTypes.array.isRequired,
  actionArea: PropTypes.object,
  selection: PropTypes.exact({
    active: PropTypes.bool.isRequired,
    selectedIds: PropTypes.instanceOf(Set).isRequired,
    onToggle: PropTypes.func.isRequired,
    onLongPress: PropTypes.func.isRequired,
    onBulkStatusChange: PropTypes.func.isRequired,
    onBulkDelete: PropTypes.func.isRequired,
    busy: PropTypes.bool.isRequired,
  }),
};
