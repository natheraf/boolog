import * as React from "react";
import { render } from "@testing-library/react";
import { createTheme, ThemeProvider } from "@mui/material";
import { MemoryRouter } from "react-router-dom";

jest.mock("./MediaController", () => ({
  MediaController: () => null,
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