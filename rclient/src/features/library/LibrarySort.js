import * as React from "react";
import PropTypes from "prop-types";
import { MenuItem, Select, Stack } from "@mui/material";

const sortOptions = [
  { label: "Date added", value: "dateAdded" },
  { label: "Title", value: "title" },
  { label: "Author", value: "author" },
  { label: "Release year", value: "publishYear" },
];

const directionOptions = [
  { label: "Ascending", value: "asc" },
  { label: "Descending", value: "des" },
];

export const LibrarySort = ({ sort, setSort }) => {
  const handleTypeChange = (event) => {
    setSort({ ...sort, by: event.target.value });
  };

  const handleDirectionChange = (event) => {
    setSort({ ...sort, direction: event.target.value });
  };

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
      >
        {sortOptions.map((option) => (
          <MenuItem key={option.value} value={option.value}>
            {option.label}
          </MenuItem>
        ))}
      </Select>
      <Select
        value={sort.direction}
        onChange={handleDirectionChange}
        size="small"
        inputProps={{ "aria-label": "Sort direction" }}
      >
        {directionOptions.map((option) => (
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