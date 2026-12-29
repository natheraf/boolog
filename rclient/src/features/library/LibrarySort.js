import * as React from "react";
import PropTypes from "prop-types";
import { Stack, ToggleButton, ToggleButtonGroup } from "@mui/material";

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
  const handleTypeChange = (_event, newSortBy) => {
    if (newSortBy === null) {
      return;
    }
    setSort({ ...sort, by: newSortBy });
  };

  const handleDirectionChange = (_event, newDirection) => {
    if (newDirection === null) {
      return;
    }
    setSort({ ...sort, direction: newDirection });
  };

  return (
    <Stack
      direction="row"
      justifyContent="flex-end"
      alignItems="center"
      spacing={1}
      sx={{ flexWrap: "wrap", p: 1 }}
    >
      <ToggleButtonGroup
        exclusive
        value={sort.by}
        onChange={handleTypeChange}
        size="small"
      >
        {sortOptions.map((option) => (
          <ToggleButton key={option.value} value={option.value}>
            {option.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
      <ToggleButtonGroup
        exclusive
        value={sort.direction}
        onChange={handleDirectionChange}
        size="small"
      >
        {directionOptions.map((option) => (
          <ToggleButton key={option.value} value={option.value}>
            {option.label}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>
    </Stack>
  );
};

LibrarySort.propTypes = {
  sort: PropTypes.object.isRequired,
  setSort: PropTypes.func.isRequired,
};