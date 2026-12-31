import * as React from "react";
import { Box, CircularProgress, Stack } from "@mui/material";
import { useNavigate, useSearchParams } from "react-router-dom";
import { HeaderV2 } from "./HeaderV2";
import PropTypes from "prop-types";
import { updateEpubDataInDotNotation } from "../../../api/IndexedDB/epubData";
import { ViewRenderer } from "./ViewRenderer";
import { loadImages } from "../epubUtils";
import { AnnotatorV2 } from "./AnnotatorV2";
import { waitForElement } from "../domUtils";
import { EpubProvider } from "./context/EpubProvider";
import { SearchIterator } from "./SearchIterator";
import { ShortcutsDialog } from "./ShortcutsDialog";
import { parsePositionFromSearchParams } from "../positionUrl";

export const EpubReaderV2 = ({ epubObject }) => {
  return (
    <EpubProvider>
      <Reader epubObject={epubObject} />
    </EpubProvider>
  );
};

/**
 * Main wrapper for epub reader v2. Epub state manager.
 * @param {*} param0
 * @returns
 */
const Reader = ({ epubObject }) => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const spine = epubObject.spine;
  const timeOutToSetProgress = React.useRef(null);
  const [progress, setProgress] = React.useState(() => {
    const urlPosition = parsePositionFromSearchParams(
      searchParams,
      spine.length
    );
    return (
      urlPosition ?? {
        spine: epubObject.progress.spine,
        part: epubObject.progress.part,
      }
    );
  });
  const [history, setHistory] = React.useState(() => [progress]);
  const [historyIndex, setHistoryIndex] = React.useState(0);
  const [displayOptions, setDisplayOptions] = React.useState(
    epubObject.displayOptions
  );
  const [forceFocus, setForceFocus] = React.useState(null);

  const [formatting, setFormatting] = React.useState(epubObject.formatting);
  const [formatMenuIsOpen, setFormatMenuIsOpen] = React.useState(false);

  const [loadedCSS, setLoadedCSS] = React.useState(false);

  const [preparedSpineIndexes, setPreparedSpineIndexes] = React.useState([]);
  const imageObjectURLs = React.useRef(new Map());

  const [annotatorAnchorEl, setAnnotatorAnchorEl] = React.useState(null);

  const [renderAnnotator, setRenderAnnotator] = React.useState(false);
  const [shortcutsDialogIsOpen, setShortcutsDialogIsOpen] =
    React.useState(false);

  const handleClose = React.useCallback(
    () => navigate("/books", { replace: true }),
    [navigate]
  );

  const handleHistoryChange = (
    spine,
    part,
    isHistoryEntry,
    doNotAddToHistory
  ) => {
    if (isHistoryEntry) {
      return setForceFocus({ type: "partProgress" });
    }
    const newHistoryEntryIsNotDuplicateOfPrevious =
      history[historyIndex]?.spine !== spine ||
      history[historyIndex]?.part !== part;
    if (
      isHistoryEntry !== true &&
      doNotAddToHistory !== true &&
      newHistoryEntryIsNotDuplicateOfPrevious
    ) {
      const newHistoryArray = [
        ...history.slice(0, historyIndex + 1),
        { spine, part },
      ];
      setHistory(newHistoryArray);
      setHistoryIndex(newHistoryArray.length - 1);
    }
  };

  const setProgressHelper = (
    spineProgress,
    partProgress,
    isHistoryEntry = false,
    doNotAddToHistory = false
  ) => {
    spineProgress = Math.min(Math.max(0, spineProgress), spine.length - 1);
    epubObject.progress.spine = spineProgress;
    epubObject.progress.part = partProgress;
    prepareSpineIndex(spineProgress);
    setForceFocus(null);
    setProgress({ spine: spineProgress, part: partProgress });
    handleHistoryChange(
      spineProgress,
      partProgress,
      isHistoryEntry,
      doNotAddToHistory
    );
    clearTimeout(timeOutToSetProgress.current);
    timeOutToSetProgress.current = setTimeout(() => {
      updateEpubDataInDotNotation({
        key: epubObject.key,
        progress: { spine: spineProgress, part: partProgress },
      });
    }, 500);
  };

  const setProgressIsHistoryEntry = (spine, part) => {
    setProgressHelper(spine, part, true);
  };

  const setProgressWithoutAddingHistory = (spine, part) => {
    setProgressHelper(spine, part, false, true);
  };

  const prepareSpineIndex = (spineIndex) => {
    for (
      let index = Math.max(0, spineIndex - 1);
      index < Math.min(spine.length, spineIndex + 2);
      index += 1
    ) {
      if (preparedSpineIndexes.includes(index)) {
        continue;
      }
      loadImages(epubObject, index, imageObjectURLs.current);
      setPreparedSpineIndexes((prev) =>
        prev.includes(index) ? prev : [...prev, index]
      );
    }
  };

  React.useEffect(() => {
    prepareSpineIndex(progress.spine);
    waitForElement("#content").then(() => setRenderAnnotator(true));
    return () => {
      imageObjectURLs.current.keys().forEach(URL.revokeObjectURL);
    };
  }, []);

  React.useEffect(() => {
    setSearchParams(
      { spine: String(progress.spine), part: String(progress.part) },
      { replace: true }
    );
  }, [progress, setSearchParams]);

  React.useEffect(() => {
    const handleOnKeyDown = (event) => {
      if (event.key === "Escape") {
        if (event.which === 229) {
          return;
        }
        handleClose();
        return;
      }
      if (["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName)) {
        return;
      }
      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }
      if (["/", "?"].includes(event.key)) {
        event.preventDefault();
        setShortcutsDialogIsOpen(true);
      }
    };
    document.addEventListener("keydown", handleOnKeyDown);
    return () => document.removeEventListener("keydown", handleOnKeyDown);
  }, [handleClose]);

  return (
    <Box
      id="epub-reader"
      sx={{
        position: "fixed",
        inset: 0,
        zIndex: (theme) => theme.zIndex.modal,
        bgcolor: "background.default",
      }}
    >
      {displayOptions.view && (
        <Box
          sx={{
            height: window.innerHeight,
            display: "flex",
            flexFlow: "column",
          }}
        >
          <HeaderV2
            sx={{ flex: "0 1 auto" }}
            epubObject={epubObject}
            spineIndex={progress.spine}
            handleClose={handleClose}
            formatting={formatting}
            setFormatting={setFormatting}
            displayOptions={displayOptions}
            setDisplayOptions={setDisplayOptions}
            history={history}
            historyIndex={historyIndex}
            setHistoryIndex={setHistoryIndex}
            setProgress={setProgressHelper}
            setProgressIsHistoryEntry={setProgressIsHistoryEntry}
            setProgressWithoutAddingHistory={setProgressWithoutAddingHistory}
            setLoadedCSS={setLoadedCSS}
            setFormatMenuIsOpen={setFormatMenuIsOpen}
            setForceFocus={setForceFocus}
          />
          <Box
            id="epub-body"
            sx={{
              backgroundColor: formatting.pageColor,
              flex: "1 1 auto",
              overflowY: "auto",
              width: "100%",
              scrollbarColor: `${formatting.textColor} ${formatting.pageColor}`,
              scrollbarWidth: "thin",
            }}
          >
            {loadedCSS &&
            (progress.spine === 0 ||
              preparedSpineIndexes.includes(progress.spine - 1)) &&
            preparedSpineIndexes.includes(progress.spine) &&
            (progress.spine + 1 === spine.length ||
              preparedSpineIndexes.includes(progress.spine + 1)) ? (
              <ViewRenderer
                epubObject={epubObject}
                spineIndex={progress.spine}
                partProgress={progress.part}
                forceFocus={forceFocus}
                setForceFocus={setForceFocus}
                formatting={formatting}
                setProgress={setProgressHelper}
                setProgressWithoutAddingHistory={
                  setProgressWithoutAddingHistory
                }
                displayOptions={displayOptions}
                formatMenuIsOpen={formatMenuIsOpen}
                handleClose={handleClose}
              />
            ) : (
              <Stack
                sx={{
                  width: "100%",
                  height: "100%",
                }}
                alignItems="center"
                justifyContent="center"
              >
                <CircularProgress disableShrink />
              </Stack>
            )}
          </Box>
          {renderAnnotator && (
            <AnnotatorV2
              epubObject={epubObject}
              displayOptions={displayOptions}
              spineIndex={progress.spine}
              anchorEl={annotatorAnchorEl}
              setAnchorEl={setAnnotatorAnchorEl}
              formatting={formatting}
            />
          )}
          <SearchIterator
            setProgressWithoutAddingHistory={setProgressWithoutAddingHistory}
            setForceFocus={setForceFocus}
          />
          <ShortcutsDialog
            open={shortcutsDialogIsOpen}
            onClose={() => setShortcutsDialogIsOpen(false)}
          />
        </Box>
      )}
    </Box>
  );
};

EpubReaderV2.propTypes = {
  epubObject: PropTypes.object.isRequired,
};

Reader.propTypes = {
  epubObject: PropTypes.object.isRequired,
};
