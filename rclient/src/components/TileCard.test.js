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