import * as React from "react";
import { useNavigate, useParams } from "react-router-dom";
import { CircularProgress, Stack } from "@mui/material";
import { useTheme } from "@emotion/react";
import { getBook } from "../api/IndexedDB/Books";
import { getFile } from "../api/IndexedDB/Files";
import {
  getEpubDataWithDefault,
  getEpubDataWithDefaultInDotNotation,
} from "../api/IndexedDB/epubData";
import { getDefaultDisplayOptions, getDefaultFormatting } from "../api/Local";
import { AlertsContext } from "../context/Alerts";
import { attachEndPage } from "../features/epub/endPage";
import { EpubReaderV2 } from "../features/epub/components/EpubReaderV2";

const loadReaderEpubObject = async (bookId, theme) => {
  const entry = await getBook("_id", bookId);
  if (entry === undefined || entry.fileId === undefined) {
    return null;
  }
  const data = await getFile(entry.fileId);
  if (data === undefined || data.epubObject === undefined) {
    return null;
  }
  const [globalDisplayOptions, globalFormatting] = await Promise.all([
    getEpubDataWithDefault({
      key: "epubGlobalDisplayOptions",
      displayOptions: getDefaultDisplayOptions(),
    }),
    getEpubDataWithDefault({
      key: "epubGlobalFormatting",
      formatting: getDefaultFormatting(theme),
    }),
  ]);
  const bookData = await getEpubDataWithDefaultInDotNotation(bookId, {
    key: bookId,
    progress: { spine: 0, part: 0 },
    notes: {},
    memos: {},
  });
  return attachEndPage(
    Object.assign(data.epubObject, bookData, {
      formatting: globalFormatting.formatting,
      displayOptions: {
        ...getDefaultDisplayOptions(),
        ...globalDisplayOptions.displayOptions,
      },
    })
  );
};

export const BookReader = () => {
  const { bookId } = useParams();
  const navigate = useNavigate();
  const theme = useTheme();
  const themeRef = React.useRef(theme);
  themeRef.current = theme;
  const addAlert = React.useContext(AlertsContext).addAlert;
  const [epubObject, setEpubObject] = React.useState(null);

  React.useEffect(() => {
    let isCurrent = true;
    loadReaderEpubObject(bookId, themeRef.current).then((object) => {
      if (!isCurrent) {
        return;
      }
      if (object === null) {
        addAlert("Book not found", "error");
        navigate("/books", { replace: true });
        return;
      }
      setEpubObject(object);
    }).catch(() => {
      if (!isCurrent) {
        return;
      }
      addAlert("Unable to open book", "error");
      navigate("/books", { replace: true });
    });
    return () => {
      isCurrent = false;
    };
  }, [bookId, addAlert, navigate]);

  if (epubObject === null) {
    return (
      <Stack
        sx={{ width: "100%", height: "90vh" }}
        alignItems="center"
        justifyContent="center"
      >
        <CircularProgress />
      </Stack>
    );
  }

  return <EpubReaderV2 epubObject={epubObject} key={bookId} />;
};