import * as React from "react";
import PropTypes from "prop-types";
import { PageView } from "./PageView";
import { ScrollView } from "./ScrollView";
import { SpineNavigator } from "./SpineNavigator";

/**
 * Content state manager: progress
 * @param {*} param0
 * @returns
 */
export const ViewRenderer = ({
  epubObject,
  spineIndex,
  partProgress,
  forceFocus,
  setForceFocus,
  formatting,
  setProgress,
  setProgressWithoutAddingHistory,
  displayOptions,
  formatMenuIsOpen,
  handleClose,
}) => {
  const viewMap = new Map([
    [
      "scroll",
      <ScrollView
        key={spineIndex}
        epubObject={epubObject}
        spineIndex={spineIndex}
        partProgress={partProgress}
        forceFocus={forceFocus}
        setForceFocus={setForceFocus}
        formatting={formatting}
        setProgress={setProgress}
        setProgressWithoutAddingHistory={setProgressWithoutAddingHistory}
        formatMenuIsOpen={formatMenuIsOpen}
      />,
    ],
    [
      "page",
      <PageView
        key={spineIndex}
        epubObject={epubObject}
        spineIndex={spineIndex}
        partProgress={partProgress}
        forceFocus={forceFocus}
        setForceFocus={setForceFocus}
        formatting={formatting}
        displayOptions={displayOptions}
        setProgress={setProgress}
        setProgressWithoutAddingHistory={setProgressWithoutAddingHistory}
        handleClose={handleClose}
      />,
    ],
  ]);

  return (
    <>
      <SpineNavigator
        epubObject={epubObject}
        spineIndex={spineIndex}
        partProgress={partProgress}
        formatting={formatting}
        displayOptions={displayOptions}
        setProgress={setProgress}
      />
      {viewMap.get(displayOptions.view)}
    </>
  );
};

ViewRenderer.propTypes = {
  epubObject: PropTypes.object.isRequired,
  spineIndex: PropTypes.number.isRequired,
  partProgress: PropTypes.number.isRequired,
  forceFocus: PropTypes.object,
  setForceFocus: PropTypes.func.isRequired,
  formatting: PropTypes.object.isRequired,
  setProgress: PropTypes.func.isRequired,
  setProgressWithoutAddingHistory: PropTypes.func.isRequired,
  displayOptions: PropTypes.object.isRequired,
  formatMenuIsOpen: PropTypes.bool.isRequired,
  handleClose: PropTypes.func.isRequired,
};
