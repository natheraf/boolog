import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { TileCard } from "./TileCard";

jest.mock("./MediaController", () => ({
  MediaController: () =>
    require("react").createElement("button", { type: "button" }, "status"),
}));

const keysData = [{ key: "title", label: "", variant: "h5" }];

const makeActionArea = () => ({
  imageOnClickKey: "fileId",
  imageOnClick: jest.fn(),
  orientation: "vertical",
});

const renderCard = ({ actionArea, selection = {} } = {}) => {
  const selectionProps = {
    active: false,
    selectedIds: new Set(),
    onToggle: jest.fn(),
    onLongPress: jest.fn(),
    ...selection,
  };
  render(
    <TileCard
      data={{
        _id: "book-1",
        title: "Test Book",
        cover_url: "/cover.jpg",
        fileId: "file-1",
      }}
      keysData={keysData}
      actionArea={actionArea}
      selection={selectionProps}
    />
  );
  return { selectionProps, actionArea };
};

const touchStartAt = (element, x = 5, y = 5) =>
  fireEvent.touchStart(element, {
    touches: [{ clientX: x, clientY: y }],
  });

beforeEach(() => {
  jest.useFakeTimers();
});

afterEach(() => {
  jest.useRealTimers();
});

test("long-press on the tile body selects the book after 500ms", () => {
  const { selectionProps } = renderCard();
  touchStartAt(screen.getByText("Test Book"));
  jest.advanceTimersByTime(500);
  expect(selectionProps.onLongPress).toHaveBeenCalledWith("book-1");
});

test("a press shorter than the threshold does nothing", () => {
  const { selectionProps } = renderCard();
  const title = screen.getByText("Test Book");
  touchStartAt(title);
  jest.advanceTimersByTime(300);
  fireEvent.touchEnd(title);
  jest.advanceTimersByTime(500);
  expect(selectionProps.onLongPress).not.toHaveBeenCalled();
});

test("moving past the tolerance cancels the long-press", () => {
  const { selectionProps } = renderCard();
  const title = screen.getByText("Test Book");
  touchStartAt(title, 0, 0);
  fireEvent.touchMove(title, { touches: [{ clientX: 40, clientY: 40 }] });
  jest.advanceTimersByTime(600);
  expect(selectionProps.onLongPress).not.toHaveBeenCalled();
});

test("press-and-hold on a tile button does not enter selection mode", () => {
  const { selectionProps } = renderCard({ actionArea: makeActionArea() });
  const button = screen
    .getByText("Test Book")
    .closest(".MuiGrid-container")
    .querySelector("button");
  expect(button).not.toBeNull();
  touchStartAt(button);
  jest.advanceTimersByTime(600);
  expect(selectionProps.onLongPress).not.toHaveBeenCalled();
});

test("the click synthesized after a long-press does not fire the cover action", () => {
  const actionArea = makeActionArea();
  const { selectionProps } = renderCard({ actionArea });
  const cover = screen.getByAltText("cover for Test Book");
  touchStartAt(screen.getByText("Test Book"));
  jest.advanceTimersByTime(500);
  expect(selectionProps.onLongPress).toHaveBeenCalledWith("book-1");
  fireEvent.click(cover);
  expect(actionArea.imageOnClick).not.toHaveBeenCalled();
  fireEvent.click(cover);
  expect(actionArea.imageOnClick).toHaveBeenCalledTimes(1);
  expect(actionArea.imageOnClick).toHaveBeenCalledWith("book-1", "file-1");
});

test("in selection mode a plain click toggles without any long-press timer", () => {
  const { selectionProps } = renderCard({ selection: { active: true } });
  touchStartAt(screen.getByText("Test Book"));
  jest.advanceTimersByTime(600);
  expect(selectionProps.onLongPress).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Test Book"));
  expect(selectionProps.onToggle).toHaveBeenCalledWith("book-1");
});