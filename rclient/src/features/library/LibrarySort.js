import * as React from "react";
import PropTypes from "prop-types";
import { Box, MenuItem, Select, Stack } from "@mui/material";
import ArrowUpwardIcon from "@mui/icons-material/ArrowUpward";
import ArrowDownwardIcon from "@mui/icons-material/ArrowDownward";

const sortOptions = [
  { label: "Date added", value: "dateAdded" },
  { label: "Title", value: "title" },
  { label: "Author", value: "author" },
  { label: "Release year", value: "publishYear" },
];

export const LibrarySort = ({ sort, setSort }) => {
  const handleTypeChange = (event) => {
    setSort({ ...sort, by: event.target.value });
  };

  const toggleDirection = () => {
    setSort({
      ...sort,
      direction: sort.direction === "asc" ? "des" : "asc",
    });
  };

  const directionLabel = sort.direction === "asc" ? "ascending" : "descending";

  return (
    <Stack
      direction="row"
      justifyContent="flex-end"
      alignItems="center"
      spacing={1}
      sx={{ flexWrap: "wrap", p: 1 }}
    >
      <Select
        value={sort.by}
        onChange={handleTypeChange}
        size="small"
        inputProps={{ "aria-label": "Sort by" }}
        renderValue={(selected) => {
          const label =
            sortOptions.find((option) => option.value === selected)?.label ??
            selected;
          return (
            <Box
              component="button"
              type="button"
              aria-label={`Toggle sort direction (currently ${directionLabel})`}
              onMouseDown={(event) => event.stopPropagation()}
              onKeyDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                toggleDirection();
              }}
              sx={{
                display: "inline-flex",
                alignItems: "center",
                gap: 0.5,
                p: 0,
                border: 0,
                background: "none",
                font: "inherit",
                color: "inherit",
                cursor: "pointer",
                "&:focus-visible": {
                  outline: "2px solid",
                  outlineColor: (theme) => theme.palette.primary.main,
                  borderRadius: 1,
                },
              }}
            >
              {label}
              {sort.direction === "asc" ? (
                <ArrowUpwardIcon sx={{ fontSize: 16 }} />
              ) : (
                <ArrowDownwardIcon sx={{ fontSize: 16 }} />
              )}
            </Box>
          );
        }}
      >
        {sortOptions.map((option) => (
          <MenuItem key={option.value} value={option.value}>
            {option.label}
          </MenuItem>
        ))}
      </Select>
    </Stack>
  );
};

LibrarySort.propTypes = {
  sort: PropTypes.object.isRequired,
  setSort: PropTypes.func.isRequired,
};