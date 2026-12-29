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
  const isAscending = sort.direction === "asc";
  const DirectionIcon = isAscending ? ArrowUpwardIcon : ArrowDownwardIcon;
  const directionLabel = isAscending ? "ascending" : "descending";

  const currentLabel =
    sortOptions.find((option) => option.value === sort.by)?.label ?? sort.by;

  const handleTypeChange = (event) => {
    setSort({ by: event.target.value, direction: "asc" });
  };

  const handleOptionClick = (value) => {
    if (value !== sort.by) {
      return;
    }
    setSort({ ...sort, direction: isAscending ? "des" : "asc" });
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
        inputProps={{
          "aria-label": `Sort by: ${currentLabel}, ${directionLabel}`,
        }}
        renderValue={() => (
          <Box
            component="span"
            sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}
          >
            {currentLabel}
            <DirectionIcon aria-hidden="true" sx={{ fontSize: 16 }} />
          </Box>
        )}
      >
        {sortOptions.map((option) => {
          const isSelected = option.value === sort.by;
          return (
            <MenuItem
              key={option.value}
              value={option.value}
              aria-label={
                isSelected ? `${option.label}, ${directionLabel}` : undefined
              }
              onClick={() => handleOptionClick(option.value)}
            >
              {option.label}
              {isSelected ? (
                <DirectionIcon aria-hidden="true" sx={{ fontSize: 16, ml: 1 }} />
              ) : null}
            </MenuItem>
          );
        })}
      </Select>
    </Stack>
  );
};

LibrarySort.propTypes = {
  sort: PropTypes.object.isRequired,
  setSort: PropTypes.func.isRequired,
};
