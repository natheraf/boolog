import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom";
import { createTheme, ThemeProvider } from "@mui/material";
import { MemoryRouter } from "react-router-dom";

jest.mock("./MediaController", () => ({
  MediaController: () =>
    require("react").createElement("button", { type: "button" }, "status"),
}));

import { TileCard } from "./TileCard";

const theme = createTheme();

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

const renderCard = (data) =>
  render(
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <TileCard data={data} keysData={keysData} />
      </MemoryRouter>
    </ThemeProvider>
  );

const renderedText = (container) =>
  container.textContent.replace(/\s+/g, " ");

test("hides metadata rows that have no value instead of printing undefined or N/A", () => {
  const { container } = renderCard({
    title: "The Great Gatsby",
    authors: [],
    publisher: [],
    cover_url: null,
  });
  const text = renderedText(container);
  expect(text).toContain("The Great Gatsby");
  expect(text).not.toContain("undefined");
  expect(text).not.toContain("N/A");
  expect(text).not.toContain("Published by");
  expect(text).not.toContain("Published in");
  expect(text).not.toContain("Pages:");
});

test("hides a metadata row whose value is an empty string", () => {
  const { container } = renderCard({
    title: "Sparse Book",
    publisher: "",
    publish_year: "",
    cover_url: null,
  });
  const text = renderedText(container);
  expect(text).toContain("Sparse Book");
  expect(text).not.toContain("Published by");
  expect(text).not.toContain("Published in");
});

test("renders publisher, year, and pages when the book has them", () => {
  const { container } = renderCard({
    title: "Probe Book",
    authors: ["Ann Author"],
    publisher: ["Probe Press"],
    publish_year: 1999,
    number_of_pages: 320,
    cover_url: null,
  });
  const text = renderedText(container);
  expect(text).toContain("by Ann Author");
  expect(text).toContain("Published by Probe Press");
  expect(text).toContain("Published in 1999");
  expect(text).toContain("Pages: 320");
});

test("keeps the read-link title row when a link exists", () => {
  const { container } = renderCard({
    title: "Linked Book",
    read_link: "https://example.com/read",
    cover_url: null,
  });
  const link = container.querySelector("a");
  expect(link).not.toBeNull();
  expect(link.getAttribute("href")).toBe("https://example.com/read");
  expect(renderedText(container)).toContain("Linked Book");
});

test("hides the publish year row for EPUB sentinel dates like 0101-01-01", () => {
  const { container } = renderCard({
    title: "Sentinel Book",
    publish_year: "0101-01-01T00:00:00+00:00",
    cover_url: null,
  });
  const text = renderedText(container);
  expect(text).toContain("Sentinel Book");
  expect(text).not.toContain("Published in");
  expect(text).not.toContain("0101-01-01");
});

test("renders a full ISO publish date as just the year", () => {
  const { container } = renderCard({
    title: "Dated Book",
    publish_year: "2018-12-01T03:00:22+00:00",
    cover_url: null,
  });
  const text = renderedText(container);
  expect(text).toContain("Published in 2018");
  expect(text).not.toContain("2018-12-01");
  expect(text).not.toContain("03:00:22");
});

const fuzzKeys = [
  { key: "title", label: "", variant: "h5" },
  { key: "authors", label: "by ", variant: "h6" },
  { key: "publisher", label: "Published by ", variant: "subtitle1" },
  { key: "publish_year", label: "Published in ", variant: "body2" },
  { key: "number_of_pages", label: "Pages: ", variant: "body2" },
  { key: "isbn", label: "ISBN: ", variant: "subtitle2" },
];

const fuzzCorpus = [
  null,
  undefined,
  "",
  "   ",
  [],
  [null],
  [""],
  [undefined],
  [{}],
  [[]],
  0,
  -1,
  1925,
  1999.7,
  NaN,
  Infinity,
  -Infinity,
  "0",
  "2018",
  "2010-05-01",
  "2018-12-01T03:00:22+00:00",
  "0101-01-01T00:00:00+00:00",
  "0001-01-01",
  "not-a-year",
  "99999999",
  " 2018 ",
  "-2018",
  "2018abc",
  {},
  { a: 1 },
  ["2018", "2019"],
  new Date("2018-01-01"),
  true,
  false,
];

const describeValue = (value) => {
  if (Array.isArray(value)) {
    return `Array(${value.map(describeValue).join(", ")})`;
  }
  if (value instanceof Date) {
    return `Date(${value.toISOString()})`;
  }
  if (typeof value === "object" && value !== null) {
    return JSON.stringify(value) ?? "object";
  }
  return String(value);
};

const renderFuzzCard = (key, value) => {
  const { container, unmount } = render(
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <TileCard
          data={{ title: "Fuzz Book", cover_url: null, [key]: value }}
          keysData={fuzzKeys}
        />
      </MemoryRouter>
    </ThemeProvider>
  );
  const rows = container.querySelector(".MuiStack-root");
  const text = (rows?.textContent ?? "").replace(/\s+/g, " ").trim();
  return { text, unmount };
};

test("fuzz: metadata rows never leak raw garbage for any key and value", () => {
  const forbidden = [
    "undefined",
    "null",
    "NaN",
    "[object Object]",
    "N/A",
    "true",
    "false",
  ];
  const dateFragments = ["T00:00:00", "0101-01-01", "2018-12-01", "03:00:22"];
  const failures = [];
  for (const keyData of fuzzKeys) {
    for (const value of fuzzCorpus) {
      const { text, unmount } = renderFuzzCard(keyData.key, value);
      const problems = [];
      for (const bad of forbidden) {
        if (text.includes(bad)) {
          problems.push(`leaked "${bad}"`);
        }
      }
      if (keyData.key === "publish_year" && text.includes("Published in")) {
        const year = Number(text.match(/Published in (\S+)/)?.[1]);
        if (
          !Number.isInteger(year) ||
          year < 1000 ||
          year > 9999
        ) {
          problems.push(`year row is not a plausible year: "${text}"`);
        }
        for (const fragment of dateFragments) {
          if (text.includes(fragment)) {
            problems.push(`leaked date fragment "${fragment}"`);
          }
        }
      }
      if (problems.length > 0) {
        failures.push(
          `${keyData.key}=${describeValue(value)}: ${problems.join(
            "; "
          )} | rows: "${text}"`
        );
      }
      unmount();
    }
  }
  expect(failures).toEqual([]);
});

test("fuzz: values with no displayable content hide their row for every key", () => {
  const hiddenEverywhere = [
    null,
    undefined,
    "",
    "   ",
    [],
    [null],
    [""],
    [undefined],
    [{}],
    [[]],
    NaN,
    Infinity,
    -Infinity,
    {},
    { a: 1 },
    true,
    false,
    new Date("2018-01-01"),
  ];
  const failures = [];
  for (const keyData of fuzzKeys) {
    if (keyData.key === "title") {
      continue;
    }
    for (const value of hiddenEverywhere) {
      const { text, unmount } = renderFuzzCard(keyData.key, value);
      if (text.includes(keyData.label.trim())) {
        failures.push(
          `${keyData.key}=${describeValue(value)}: row should hide but rows read "${text}"`
        );
      }
      unmount();
    }
  }
  const hiddenYears = [
    "0",
    "-2018",
    "not-a-year",
    "99999999",
    "0101-01-01T00:00:00+00:00",
    "0001-01-01",
  ];
  for (const value of hiddenYears) {
    const { text, unmount } = renderFuzzCard("publish_year", value);
    if (text.includes("Published in")) {
      failures.push(
        `publish_year=${describeValue(value)}: row should hide but rows read "${text}"`
      );
    }
    unmount();
  }
  expect(failures).toEqual([]);
});

test("fuzz: displayable values render their row", () => {
  const cases = [
    ["title", "Real Title", "Real Title"],
    ["authors", ["Ann Author"], "by Ann Author"],
    ["publisher", "Probe Press", "Published by Probe Press"],
    ["publisher", ["A", "B"], "Published by A and B"],
    [
      "publisher",
      ["A", "B", "C", "D", "E"],
      "Published by A, B and 2 others",
    ],
    ["publish_year", "2018", "Published in 2018"],
    ["publish_year", "2010-05-01", "Published in 2010"],
    ["publish_year", 1925, "Published in 1925"],
    ["publish_year", " 2018 ", "Published in 2018"],
    ["publish_year", "2018-12-01T03:00:22+00:00", "Published in 2018"],
    ["number_of_pages", 320, "Pages: 320"],
    ["number_of_pages", 0, "Pages: 0"],
    ["isbn", ["9780000000001"], "ISBN: 9780000000001"],
  ];
  const failures = [];
  for (const [key, value, expectedRow] of cases) {
    const { text, unmount } = renderFuzzCard(key, value);
    if (!text.includes(expectedRow)) {
      failures.push(
        `${key}=${describeValue(value)}: expected row "${expectedRow}" but rows read "${text}"`
      );
    }
    unmount();
  }
  expect(failures).toEqual([]);
});
const selectionKeysData = [{ key: "title", label: "", variant: "h5" }];

const makeActionArea = () => ({
  imageOnClickKey: "fileId",
  imageOnClick: jest.fn(),
  orientation: "vertical",
});

const renderSelectionCard = ({ actionArea, selection = {} } = {}) => {
  const selectionProps = {
    active: false,
    selectedIds: new Set(),
    onToggle: jest.fn(),
    onLongPress: jest.fn(),
    onBulkStatusChange: jest.fn(),
    onBulkDelete: jest.fn(),
    busy: false,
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
      keysData={selectionKeysData}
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

describe("selection mode", () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test("long-press on the tile body enters selection mode after 500ms", () => {
    const { selectionProps } = renderSelectionCard();
    touchStartAt(screen.getByText("Test Book"));
    jest.advanceTimersByTime(500);
    expect(selectionProps.onLongPress).toHaveBeenCalledWith();
  });

  test("a press shorter than the threshold does nothing", () => {
    const { selectionProps } = renderSelectionCard();
    const title = screen.getByText("Test Book");
    touchStartAt(title);
    jest.advanceTimersByTime(300);
    fireEvent.touchEnd(title);
    jest.advanceTimersByTime(500);
    expect(selectionProps.onLongPress).not.toHaveBeenCalled();
  });

  test("moving past the tolerance cancels the long-press", () => {
    const { selectionProps } = renderSelectionCard();
    const title = screen.getByText("Test Book");
    touchStartAt(title, 0, 0);
    fireEvent.touchMove(title, { touches: [{ clientX: 40, clientY: 40 }] });
    jest.advanceTimersByTime(600);
    expect(selectionProps.onLongPress).not.toHaveBeenCalled();
  });

  test("press-and-hold on a tile button does not enter selection mode", () => {
    const { selectionProps } = renderSelectionCard({
      actionArea: makeActionArea(),
    });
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
    const { selectionProps } = renderSelectionCard({ actionArea });
    const cover = screen.getByAltText("cover for Test Book");
    touchStartAt(screen.getByText("Test Book"));
    jest.advanceTimersByTime(500);
    expect(selectionProps.onLongPress).toHaveBeenCalledWith();
    fireEvent.click(cover);
    expect(actionArea.imageOnClick).not.toHaveBeenCalled();
    fireEvent.click(cover);
    expect(actionArea.imageOnClick).toHaveBeenCalledTimes(1);
    expect(actionArea.imageOnClick).toHaveBeenCalledWith("book-1", "file-1");
  });

  test("in selection mode a plain click toggles without any long-press timer", () => {
    const { selectionProps } = renderSelectionCard({
      selection: { active: true },
    });
    touchStartAt(screen.getByText("Test Book"));
    jest.advanceTimersByTime(600);
    expect(selectionProps.onLongPress).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText("Test Book"));
    expect(selectionProps.onToggle).toHaveBeenCalledWith("book-1");
  });

  test("the action bar stays visible in selection mode", () => {
    renderSelectionCard({
      actionArea: makeActionArea(),
      selection: { active: true },
    });
    expect(
      screen.getByRole("button", { name: "status" })
    ).toBeInTheDocument();
  });

  test("clicking inside the action bar does not toggle the row", () => {
    const { selectionProps } = renderSelectionCard({
      actionArea: makeActionArea(),
      selection: { active: true },
    });
    fireEvent.click(screen.getByRole("button", { name: "status" }));
    expect(selectionProps.onToggle).not.toHaveBeenCalled();
  });

  test("no checkbox over the cover in selection mode", () => {
    renderSelectionCard({
      actionArea: makeActionArea(),
      selection: { active: true },
    });
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});

test("resyncs the displayed book when a new library snapshot replaces the data prop", () => {
  const tree = (cover) => (
    <ThemeProvider theme={theme}>
      <MemoryRouter>
        <TileCard
          data={{ title: "Snapshot Book", cover_url: cover }}
          keysData={keysData}
        />
      </MemoryRouter>
    </ThemeProvider>
  );
  const { container, rerender } = render(tree("blob:first"));
  expect(container.querySelector("img")).toHaveAttribute("src", "blob:first");
  rerender(tree("blob:second"));
  expect(container.querySelector("img")).toHaveAttribute("src", "blob:second");
});
