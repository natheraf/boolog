import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { createTheme, ThemeProvider } from "@mui/material";
import { MemoryRouter } from "react-router-dom";

import { TileCard } from "./TileCard";

jest.mock("../views/CreateBook", () => ({ CreateBook: () => null }));

const theme = createTheme();

const keysData = [{ key: "title", label: "", variant: "h5" }];

const renderCard = () => {
  const selection = {
    active: false,
    selectedIds: new Set(),
    onToggle: jest.fn(),
    onLongPress: jest.fn(),
    onBulkStatusChange: jest.fn(),
    onBulkDelete: jest.fn(),
    busy: false,
  };
  const actionArea = {
    api: {
      getBook: jest.fn().mockResolvedValue({
        _id: "book-1",
        title: "Test Book",
        status: "Reading",
      }),
      setBook: jest.fn().mockResolvedValue("book-1"),
      deleteBook: jest.fn().mockResolvedValue(),
    },
    mediaUniqueIdentifier: ["_id", "xId"],
    orientation: "horizontal",
    inLibrary: true,
    imageOnClickKey: "fileId",
    imageOnClick: jest.fn(),
    onBookDeleted: jest.fn(),
  };
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <TileCard
          data={{
            _id: "book-1",
            title: "Test Book",
            cover_url: null,
            fileId: "file-1",
          }}
          keysData={keysData}
          actionArea={actionArea}
          selection={selection}
        />
      </MemoryRouter>
    </ThemeProvider>
  );
  return { selection, actionArea };
};

describe("touch events from dialogs rendered inside the card", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test("a long press inside the open delete dialog does not enter selection mode", async () => {
    const { selection } = renderCard();
    fireEvent.click(
      await screen.findByRole("button", { name: "Delete" })
    );
    expect(
      await screen.findByText("Deleting from library?")
    ).toBeInTheDocument();

    const dialogText = screen.getByText(/destroy all data/i);
    fireEvent.touchStart(dialogText, { touches: [{ clientX: 5, clientY: 5 }] });
    jest.advanceTimersByTime(600);

    expect(selection.onLongPress).not.toHaveBeenCalled();
  });
});
