import * as React from "react";
import { act, render } from "@testing-library/react";
import { ContinuousScrollView } from "./ContinuousScrollView";

// attachOnClickListenersToLinkElements returns nothing, so ContinuousScrollView's effect cleanup would throw on unmount.
jest.mock("../domUtils", () => ({
  attachOnClickListenersToLinkElements: () => () => {},
}));

const rect = (top, height) => ({
  top,
  bottom: top + height,
  left: 0,
  right: 100,
  width: 100,
  x: 0,
  y: top,
  height,
});

let epubBody;

beforeEach(() => {
  jest.useFakeTimers();
  epubBody = document.createElement("div");
  epubBody.id = "epub-body";
  epubBody.scroll = jest.fn();
  document.body.appendChild(epubBody);

  jest
    .spyOn(HTMLElement.prototype, "getBoundingClientRect")
    .mockImplementation(function () {
      if (this.id === "content") {
        return rect(0, 1000);
      }
      if (this.className === "note-target") {
        return rect(500, 100);
      }
      return rect(0, 0);
    });
});

afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
  epubBody.remove();
});

test("go to location scrolls to a class-based annotation target", () => {
  const setProgress = jest.fn();
  const setForceFocus = jest.fn();

  render(
    <ContinuousScrollView
      epubObject={{
        spine: [{ element: '<p class="note-target">target</p>' }],
        spineIndexMap: {},
      }}
      spineIndex={0}
      partProgress={0}
      forceFocus={{
        type: "element",
        attributeName: "class",
        attributeValue: "note-target",
      }}
      setForceFocus={setForceFocus}
      formatting={{ pageWidth: 500, backgroundColor: "#ffffff" }}
      setProgress={setProgress}
    />
  );

  act(() => {
    jest.runAllTimers();
  });

  expect(setProgress).toHaveBeenCalledWith(0, 0.5);
  expect(epubBody.scroll).toHaveBeenCalled();
  expect(setForceFocus).toHaveBeenCalledWith(null);
});