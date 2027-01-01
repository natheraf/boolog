import * as React from "react";
import { useNavigate } from "react-router-dom";
import {
  addBookFromEpub,
  addUrlsToLocalBooks,
  getAllBooks,
  indexedDBBooksInterface,
} from "../api/IndexedDB/Books";
import { Tiles } from "../components/Tiles";
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Box,
  Checkbox,
  Collapse,
  Fade,
  Grid,
  Paper,
  Skeleton,
  Slide,
  Stack,
  Typography,
} from "@mui/material";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import PauseIcon from "@mui/icons-material/Pause";
import StopIcon from "@mui/icons-material/Stop";
import PlaylistAddIcon from "@mui/icons-material/PlaylistAdd";
import DoneIcon from "@mui/icons-material/Done";
import { useTheme } from "@emotion/react";
import { CollapsibleFab } from "../components/CollapsibleFab";
import { CreateBook } from "./CreateBook";
import { AlertsContext } from "../context/Alerts";
import { Loading } from "../features/loading/Loading";
import {
  getFilenameFromContentDisposition,
  handleSimpleRequest,
} from "../api/Axios";
import { LibrarySort } from "../features/library/LibrarySort";
import {
  defaultShelfSorts,
  sortLibraryBooks,
} from "../features/library/bookSort";
import { BulkDeleteDialog } from "../features/library/BulkDeleteDialog";
import { bulkDelete, bulkSetStatus } from "../features/library/bulkActions";
import {
  RegroupFlipContext,
  useRegroupFlip,
} from "../features/library/regroupFlip";
import { useBookSelection } from "../features/library/selection";
import { goToAppPath } from "../utils/navigationUtils";

export const BookLog = () => {
  const addAlert = React.useContext(AlertsContext).addAlert;
  const navigate = useNavigate();
  const theme = useTheme();
  const [library, setLibrary] = React.useState({
    Reading: { items: [], total_items: 0 },
    Paused: { items: [], total_items: 0 },
    Planning: { items: [], total_items: 0 },
    Dropped: { items: [], total_items: 0 },
    Finished: { items: [], total_items: 0 },
  });
  const [openEditor, setOpenEditor] = React.useState(false);
  const [accordionSettings, setAccordionSettings] = React.useState(
    localStorage.getItem("BookLogAccordionSettings") !== null
      ? JSON.parse(localStorage.getItem("BookLogAccordionSettings"))
      : {
          Reading: { defaultExpanded: true },
          Paused: { defaultExpanded: true },
          Planning: { defaultExpanded: true },
          Dropped: { defaultExpanded: false },
          Finished: { defaultExpanded: true },
        }
  );
  const [shelfSorts, setShelfSorts] = React.useState(() => {
    const storedShelfSorts = localStorage.getItem("BookLogShelfSortSettings");
    return storedShelfSorts !== null
      ? JSON.parse(storedShelfSorts)
      : defaultShelfSorts(Object.keys(library));
  });
  const [isLoading, setIsLoading] = React.useState(true);
  const [isImporting, setIsImporting] = React.useState(false);
  const [importingProgress, setImportingProgress] = React.useState({});
  const [importingSubtext, setImportingSubtext] = React.useState(new Set());
  const [showImportSample, setShowImportSample] = React.useState(false);
  const {
    active: selectionActive,
    selectedIds,
    activate,
    deactivate,
    toggle,
    selectSection,
  } = useBookSelection();
  const [bulkBusy, setBulkBusy] = React.useState(false);
  const [openBulkDelete, setOpenBulkDelete] = React.useState(false);
  const coverObjectUrls = React.useRef([]);
  const libraryLoadTokenRef = React.useRef(0);

  const keysData = [
    { key: "title", label: "", variant: "h5" },
    { key: "authors", label: "by ", variant: "h6" },
    {
      key: "publisher",
      label: "Published by ",
      variant: "subtitle1",
    },
    {
      key: "publish_year",
      label: "Published in ",
      variant: "body2",
    },
    {
      key: "number_of_pages",
      label: "Pages: ",
      variant: "body2",
    },
  ];

  const importSampleBook = () => {
    handleSimpleRequest("GET", { responseType: "blob" }, "resources/get", {
      key: "sampleEpub",
    })
      .then((res) => {
        const file = new File(
          [res.data],
          getFilenameFromContentDisposition(res),
          {
            type: res.data.type,
          }
        );
        addBookFromEpub(file).then(() => goToAppPath("books"));
      })
      .catch((error) =>
        error instanceof Error
          ? console.log(error)
          : console.log("unknown error")
      );
  };

  const handleDrop = (event) => {
    event.preventDefault();
    let files = [];
    if (
      event.dataTransfer.items &&
      event.dataTransfer.items.length > 0 &&
      event.dataTransfer.items[0].kind === "file"
    ) {
      files = event.dataTransfer.items;
    } else if (
      event.dataTransfer.files &&
      event.dataTransfer.files.length > 0
    ) {
      files = event.dataTransfer.files;
    }
    setImportingProgress({ current: 0, total: files.length });
    if (files.length > 0) {
      setIsImporting(true);
      const resolves = [...Array(files.length)];
      const promises = [...Array(files.length)].map(
        (_, index) =>
          new Promise((resolve, reject) => (resolves[index] = resolve))
      );
      for (let index = 0; index < files.length; index += 1) {
        const name = files[index].getAsFile().name;
        setImportingSubtext((prev) => prev.add(name));
        addBookFromEpub(files[index].getAsFile()).then((res) => {
          resolves[index](res);
          setImportingSubtext((prev) => {
            prev.delete(name);
            return prev;
          });
          setImportingProgress((prev) => ({
            ...prev,
            current: prev.current + 1,
          }));
        });
      }
      Promise.all(promises).then(() => window.location.reload(false));
    }
  };

  const handleDragOver = (event) => {
    event.preventDefault();
  };

  const handleShelfSortChange = (status, newSort) => {
    const nextShelfSorts = { ...shelfSorts, [status]: newSort };
    setShelfSorts(nextShelfSorts);
    localStorage.setItem(
      "BookLogShelfSortSettings",
      JSON.stringify(nextShelfSorts)
    );
  };

  const handleOpenEpub = (id) => navigate(`/books/${id}`);

  const loadLibrary = React.useCallback(
    () => {
      // Overlapping loads can settle out of order; only the latest-started load may apply.
      const token = ++libraryLoadTokenRef.current;
      return getAllBooks()
        .then((res) =>
          addUrlsToLocalBooks(res).then((res) => {
            if (token !== libraryLoadTokenRef.current) {
              for (const item of res) {
                if (
                  typeof item.cover_url === "string" &&
                  item.cover_url.startsWith("blob:")
                ) {
                  URL.revokeObjectURL(item.cover_url);
                }
              }
              return;
            }
            for (const url of coverObjectUrls.current) {
              URL.revokeObjectURL(url);
            }
            coverObjectUrls.current = res
              .map((item) => item.cover_url)
              .filter(
                (url) => typeof url === "string" && url.startsWith("blob:")
              );
            const obj = {
              Reading: { items: [], total_items: 0 },
              Paused: { items: [], total_items: 0 },
              Planning: { items: [], total_items: 0 },
              Dropped: { items: [], total_items: 0 },
              Finished: { items: [], total_items: 0 },
            };
            for (const item of res) {
              obj[item.status].items.push(item);
            }
            setShowImportSample(res.length === 0);
            setLibrary(obj);
            setIsLoading(false);
          })
        )
        .catch((error) => {
          console.log(error);
          addAlert(
            "Unable to get library data. Please contact support@ericma.net",
            "error"
          );
        });
    },
    [addAlert]
  );

  const actionArea = {
    api: indexedDBBooksInterface,
    mediaUniqueIdentifier: ["_id", "xId"],
    orientation: "horizontal",
    inLibrary: true,
    imageOnClick: handleOpenEpub,
    imageOnClickKey: "fileId",
    onBookDeleted: loadLibrary,
    onBookStatusChanged: loadLibrary,
  };

  const statuses = [
    {
      status: "Reading",
      label: "Reading",
      labelIcon: <PlayArrowIcon />,
    },
    {
      status: "Paused",
      label: "Paused",
      labelIcon: <PauseIcon />,
    },
    {
      status: "Planning",
      label: "Planning to Read",
      labelIcon: <PlaylistAddIcon />,
    },
    {
      status: "Dropped",
      label: "Dropped",
      labelIcon: <StopIcon />,
    },
    {
      status: "Finished",
      label: "Finished",
      labelIcon: <DoneIcon />,
    },
  ];

  const [expanded, setExpanded] = React.useState(() => {
    const res = {};
    for (const obj of statuses) {
      res[obj.status] = true;
    }
    return res;
  });

  React.useEffect(() => {
    loadLibrary();
    document.body.scrollTop = document.documentElement.scrollTop = 0;
  }, []);

  const sortedLibrary = React.useMemo(() => {
    const res = {};
    for (const [status, shelf] of Object.entries(library)) {
      res[status] = {
        ...shelf,
        items: sortLibraryBooks(shelf.items, shelfSorts[status]),
      };
    }
    return res;
  }, [library, shelfSorts]);

  const libraryStackRef = React.useRef(null);
  const { movedKeys } = useRegroupFlip({
    library,
    sortedLibrary,
    expanded,
    shelfSorts,
    containerRef: libraryStackRef,
  });

  const handleBulkStatusChange = React.useCallback(
    (status) => {
      setBulkBusy(true);
      bulkSetStatus([...selectedIds], status, indexedDBBooksInterface)
        .then(({ failures }) => {
          if (failures > 0) {
            addAlert(
              `Could not update the status of ${failures} of ${selectedIds.size} selected books.`,
              "error"
            );
          }
        })
        .finally(() => {
          setBulkBusy(false);
          loadLibrary();
        });
    },
    [selectedIds, loadLibrary, addAlert]
  );

  const handleBulkDelete = () => {
    setBulkBusy(true);
    bulkDelete([...selectedIds], indexedDBBooksInterface)
      .then(({ failures }) => {
        if (failures > 0) {
          addAlert(
            `Could not delete ${failures} of ${selectedIds.size} selected books.`,
            "error"
          );
        }
      })
      .finally(() => {
        setBulkBusy(false);
        deactivate();
        loadLibrary();
      });
  };

  const tilesSelection = React.useMemo(
    () => ({
      active: selectionActive,
      selectedIds,
      onToggle: toggle,
      onLongPress: activate,
      onBulkStatusChange: handleBulkStatusChange,
      onBulkDelete: () => setOpenBulkDelete(true),
      busy: bulkBusy,
    }),
    [
      selectionActive,
      selectedIds,
      toggle,
      activate,
      handleBulkStatusChange,
      bulkBusy,
    ]
  );

  React.useEffect(() => {
    if (!selectionActive) {
      return;
    }
    addAlert("Selection mode: actions will apply to all selected books.", "info");
  }, [selectionActive, addAlert]);

  React.useEffect(() => {
    if (!selectionActive) {
      return undefined;
    }
    const handleKeyDown = (event) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        target.closest(
          'input:not([type="checkbox"]):not([type="radio"]), textarea, select, [contenteditable=\'true\'], [role=\'dialog\'], [role=\'menu\']'
        )
      ) {
        return;
      }
      if (event.key === "Escape") {
        deactivate();
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => window.removeEventListener("keydown", handleKeyDown, true);
  }, [selectionActive, deactivate]);

  if (isLoading) {
    return (
      <Fade in={true} timeout={1000}>
        <Stack spacing={2}>
          {[4, 0, 3].map((numOfItems) => (
            <Paper key={numOfItems.toString()}>
              <Stack spacing={2} p={2}>
                <Skeleton variant="rounded" width={"100%"} height={60} />
                <Paper elevation={0}>
                  <Stack spacing={2} p={2}>
                    <Grid
                      container
                      direction={"row"}
                      justifyContent={"space-evenly"}
                      alignItems={"center"}
                      gap={2}
                    >
                      {[...Array(numOfItems).keys()].map((e) => (
                        <Grid item width={"600px"} key={e.toString()}>
                          <Paper>
                            <Stack direction="row" spacing={2} p={2}>
                              <Skeleton
                                variant="rounded"
                                width={"200px"}
                                height={"200px"}
                              />
                              <Stack
                                spacing={2}
                                justifyContent={"center"}
                                width={"100%"}
                              >
                                {[50, 30, 15, 10].map((heights) => (
                                  <Skeleton
                                    variant="rounded"
                                    width={"100%"}
                                    height={heights}
                                    key={heights.toString()}
                                  />
                                ))}
                              </Stack>
                            </Stack>
                          </Paper>
                        </Grid>
                      ))}
                    </Grid>
                  </Stack>
                </Paper>
              </Stack>
            </Paper>
          ))}
          <Skeleton variant="rounded" width={"100%"} height={60} />
          <Skeleton variant="rounded" width={"100%"} height={60} />
          <Skeleton variant="rounded" width={"100%"} height={60} />
        </Stack>
      </Fade>
    );
  }

  if (isImporting) {
    return (
      <Box
        sx={{
          width: "100%",
          height: "90vh",
        }}
      >
        <Loading
          loadingText={"Importing"}
          loadingProgress={importingProgress}
          subLoadingText={[...importingSubtext].join("\n")}
        />
      </Box>
    );
  }

  return (
    <>
      <CollapsibleFab
        setOpenEditor={setOpenEditor}
        setIsImporting={setIsImporting}
        selectionActive={selectionActive}
        onToggleSelection={selectionActive ? deactivate : () => activate()}
      />
      <CreateBook
        open={openEditor}
        setOpen={setOpenEditor}
        setDataObject={() => {}}
        syncMediaObject={() => window.location.reload()}
      />
      <Stack
        ref={libraryStackRef}
        onDrop={handleDrop}
        onDragOver={handleDragOver}
      >
        {showImportSample ? (
          <Fade timeout={2000} in={true}>
            <Typography
              sx={{
                alignSelf: "center",
                padding: 1,
                color: theme.palette.primary.main,
                cursor: "pointer",
              }}
              onClick={importSampleBook}
            >
              Start with a sample book
            </Typography>
          </Fade>
        ) : null}
        <RegroupFlipContext.Provider value={movedKeys}>
          {statuses.map((obj, index) => {
            const sectionIds = sortedLibrary[obj.status].items.map(
              (item) => item._id
            );
            const selectedInSection = sectionIds.filter((id) =>
              selectedIds.has(id)
            );
            return (
              <Slide
                key={obj.status}
                timeout={(100 * index + 300) * theme.transitions.reduceMotion}
                in={true}
              >
                <Accordion
                  expanded={expanded[obj.status]}
                  slots={{ transition: Collapse }}
                  slotProps={{
                    transition: {
                      timeout: 400 * theme.transitions.reduceMotion,
                    },
                  }}
                  onChange={(_event, isExpanded) => {
                    setExpanded((prev) => ({
                      ...prev,
                      [obj.status]: isExpanded,
                    }));
                  }}
                >
                  <AccordionSummary
                    aria-controls={obj.label}
                    expandIcon={<ExpandMoreIcon />}
                  >
                    <Stack
                      direction="row"
                      alignItems={"center"}
                      sx={{ width: "100%" }}
                    >
                      <Stack direction="row" spacing={2} alignItems={"center"}>
                        {obj.labelIcon}
                        <Typography variant="h5">{obj.label}</Typography>
                        {selectionActive ? (
                          <Checkbox
                            inputProps={{
                              "aria-label": `Select all in ${obj.label}`,
                            }}
                            checked={
                              sectionIds.length > 0 &&
                              selectedInSection.length === sectionIds.length
                            }
                            indeterminate={
                              selectedInSection.length > 0 &&
                              selectedInSection.length < sectionIds.length
                            }
                            disabled={sectionIds.length === 0}
                            onClick={(event) => event.stopPropagation()}
                            onKeyDown={(event) => event.stopPropagation()}
                            onChange={() => selectSection(sectionIds)}
                          />
                        ) : null}
                      </Stack>
                      {expanded[obj.status] ? (
                        <Stack
                          direction="row"
                          spacing={1}
                          alignItems="center"
                          sx={{ ml: "auto" }}
                          onClick={(event) => event.stopPropagation()}
                        >
                          <Typography>Sort by:</Typography>
                          <LibrarySort
                            sort={shelfSorts[obj.status]}
                            setSort={(newSort) =>
                              handleShelfSortChange(obj.status, newSort)
                            }
                          />
                        </Stack>
                      ) : null}
                    </Stack>
                  </AccordionSummary>
                  <AccordionDetails>
                    <Paper elevation={0} sx={{ p: 2 }}>
                      <Tiles
                        objectArray={sortedLibrary[obj.status]}
                        keysData={keysData}
                        actionArea={actionArea}
                        selection={tilesSelection}
                      />
                    </Paper>
                  </AccordionDetails>
                </Accordion>
              </Slide>
            );
          })}
        </RegroupFlipContext.Provider>
      </Stack>
      <BulkDeleteDialog
        open={openBulkDelete}
        selectedCount={selectedIds.size}
        onClose={() => setOpenBulkDelete(false)}
        onConfirm={handleBulkDelete}
      />
    </>
  );
};

