import * as React from "react";
import PropTypes from "prop-types";
import { Box, IconButton, MenuItem, Select, Stack } from "@mui/material";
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
              component="span"
              sx={{ display: "inline-flex", alignItems: "center" }}
            >
              {label}
              <IconButton
                size="small"
                aria-label={`Sort direction: ${directionLabel}`}
                onMouseDown={(event) => event.stopPropagation()}
                onKeyDown={(event) => event.stopPropagation()}
                onClick={(event) => {
                  event.stopPropagation();
                  toggleDirection();
                }}
                sx={{ p: 0.25, ml: 0.5 }}
              >
                {sort.direction === "asc" ? (
                  <ArrowUpwardIcon sx={{ fontSize: 18 }} />
                ) : (
                  <ArrowDownwardIcon sx={{ fontSize: 18 }} />
                )}
              </IconButton>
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