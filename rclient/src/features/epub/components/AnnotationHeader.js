import * as React from "react";
import PropTypes from "prop-types";
import {
  AppBar,
  Checkbox,
  FormControlLabel,
  IconButton,
  Paper,
  Stack,
  Tooltip,
} from "@mui/material";
import { SmallTab, SmallTabs } from "../../CustomComponents";
import BorderColorIcon from "@mui/icons-material/BorderColor";
import StickyNote2Icon from "@mui/icons-material/StickyNote2";
import CloseIcon from "@mui/icons-material/Close";
import { AnnotationSort } from "./AnnotationSort";

export const AnnotationHeader = ({
  tab,
  setTab,
  sort,
  setSort,
  handleCloseAnnotation,
  displayOptions,
  setDisplayOptions,
}) => {
  const tabOptions = [
    { title: "Notes", icon: BorderColorIcon, value: "notes" },
    { title: "Memos", icon: StickyNote2Icon, value: "memos" },
  ];
  const tabIndexValue = tabOptions.findIndex((option) => option.value === tab);

  const handleOnChangeTab = (_event, index) => {
    setTab(tabOptions[index].value);
  };

  const handleCheckedOnChange = (key) => (event) => {
    const checked = event.target.checked;
    setDisplayOptions({ ...displayOptions, [key]: checked });
  };

  return (
    <AppBar
      id="annotation-viewer-header"
      position="sticky"
      sx={{
        marginTop: -1,
        p: 1,
        width: "100%",
      }}
    >
      <Stack spacing={2}>
        <Stack
          spacing={1}
          direction={"row"}
          alignItems={"center"}
          justifyContent={"space-between"}
        >
          <Paper sx={{ width: "100%", overflow: "hidden" }}>
            <SmallTabs
              variant="fullWidth"
              value={tabIndexValue}
              onChange={handleOnChangeTab}
              tabpanelheight={"100%"}
            >
              {tabOptions.map((option) => (
                <SmallTab
                  key={option.value}
                  icon={<option.icon />}
                  iconPosition="end"
                  label={option.title}
                  tabpanelheight={"100%"}
                />
              ))}
            </SmallTabs>
          </Paper>
          <Tooltip title={"Close (esc)"}>
            <IconButton onClick={handleCloseAnnotation} size="small">
              <CloseIcon />
            </IconButton>
          </Tooltip>
        </Stack>
        <AnnotationSort tab={tab} sort={sort} setSort={setSort} />
        <FormControlLabel
          control={<Checkbox size="small" sx={{ color: "inherit" }} />}
          checked={displayOptions.showHighlights}
          onChange={handleCheckedOnChange("showHighlights")}
          label="Show highlights"
          slotProps={{
            typography: { variant: "subtitle2", sx: { color: "inherit" } },
          }}
          sx={{ marginLeft: 1 }}
        />
      </Stack>
    </AppBar>
  );
};

AnnotationHeader.propTypes = {
  tab: PropTypes.string.isRequired,
  setTab: PropTypes.func.isRequired,
  sort: PropTypes.object.isRequired,
  setSort: PropTypes.func.isRequired,
  handleCloseAnnotation: PropTypes.func.isRequired,
  displayOptions: PropTypes.object.isRequired,
  setDisplayOptions: PropTypes.func.isRequired,
};
