import * as React from "react";
import { UserInfoContext } from "./UserInfo";
import { AlertsContext } from "./Alerts";
import { handleSimpleRequest } from "../api/Axios";
import {
  deleteBook,
  getAllBooks,
  setBook,
  syncMultipleToCloud as syncMultipleBooksToCloud,
} from "../api/IndexedDB/Books";
import { updateLastSynced } from "../api/IndexedDB/Users";
import { syncEpubDataWithCloud } from "../api/IndexedDB/epubData";
import { getAllFiles, trimFiles } from "../api/IndexedDB/Files";
import {
  getOne as getOneFromDrive,
  listFiles,
  sendOne as sendOneToDrive,
  trimDriveFiles,
} from "../api/drive";
import { runSessionSync } from "../features/sync/sessionSync";
import { Loading } from "../features/loading/Loading";
import { Box } from "@mui/material";

const TRACK_ORDER = ["drive", "epub", "books"];

export const Sync = ({ children }) => {
  const userInfoContext = React.useContext(UserInfoContext);
  const { addAlert } = React.useContext(AlertsContext);
  const [isLoading, setIsLoading] = React.useState(
    userInfoContext.isLoggedIn()
  );
  const [loadingProgress, setLoadingProgress] = React.useState([
    { label: "Syncing Drive Files...", finished: false },
    { label: "Syncing Epub Data...", finished: false },
    { label: "Syncing Books Data...", finished: false },
  ]);
  // Per-mount guard for the current login session. Replaces the module-level
  // `ranOnce`: the effect re-runs whenever the login state flips (SPA login
  // after mount), but one session only syncs once even if the effect fires
  // again for the same state (StrictMode double-invocation).
  const syncedSessionRef = React.useRef(false);

  React.useEffect(() => {
    if (userInfoContext.isLoggedIn() === false) {
      syncedSessionRef.current = false;
      trimFiles().catch((error) => console.error(error));
      return;
    }
    if (syncedSessionRef.current === true) {
      return;
    }
    syncedSessionRef.current = true;
    setIsLoading(true);
    runSessionSync({
      now: () => Date.now(),
      addAlert,
      onTrackFinished: (name) => {
        const index = TRACK_ORDER.indexOf(name);
        setLoadingProgress((prev) =>
          prev.map((entry, entryIndex) =>
            entryIndex === index ? { ...entry, finished: true } : entry
          )
        );
      },
      fetchBookSnapshot: () => handleSimpleRequest("GET", {}, "lists/get/all"),
      getAllBooks,
      setBook: (book) => setBook(book, "_id", true),
      deleteBook: (book) => deleteBook(book, "_id", true),
      pushBooks: syncMultipleBooksToCloud,
      syncEpubData: syncEpubDataWithCloud,
      markSynced: (value) => updateLastSynced(value),
      isDriveWritesEnabled: () =>
        localStorage.getItem("allowGoogleDriveWrites") === "true",
      listDriveFiles: listFiles,
      trimFiles,
      trimDriveFiles,
      getAllFiles,
      sendOneToDrive,
      getOneFromDrive,
    }).finally(() => setIsLoading(false));
  }, [userInfoContext, addAlert]);

  if (isLoading) {
    return (
      <Box
        sx={{
          width: "100%",
          height: "90vh",
        }}
      >
        <Loading
          loadingText={"Syncing"}
          loadingProgress={{
            current: loadingProgress.filter((e) => e.finished).length,
            total: 3,
          }}
          subLoadingText={loadingProgress
            .filter((e) => e.finished === false)
            .map((e) => e.label)
            .join("\n")}
        />
      </Box>
    );
  }

  return children;
};