import * as React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { LibrarySort } from "./LibrarySort";

const SortHarness = ({ initialSort }) => {
  const [sort, setSort] = React.useState(initialSort);
  return <LibrarySort sort={sort} setSort={setSort} />;
};

const trigger = () => screen.getByRole("combobox");

const openMenu = () => {
  fireEvent.mouseDown(trigger());
};

test("the control starts on Date added, ascending", () => {
  render(<SortHarness initialSort={{ by: "dateAdded", direction: "asc" }} />);
  expect(trigger()).toHaveAccessibleName("Sort by: Date added, ascending");
});

test("pressing the control anywhere opens the sort list", async () => {
  render(<SortHarness initialSort={{ by: "dateAdded", direction: "asc" }} />);
  fireEvent.mouseDown(within(trigger()).getByText("Date added"));
  for (const name of [
    "Date added, ascending",
    "Title",
    "Author",
    "Release year",
  ]) {
    expect(
      await screen.findByRole("option", { name, exact: true })
    ).toBeInTheDocument();
  }
});

test("the open list marks the selected option with the current direction", async () => {
  render(<SortHarness initialSort={{ by: "title", direction: "des" }} />);
  openMenu();
  expect(
    await screen.findByRole("option", { name: "Title, descending", exact: true })
  ).toBeInTheDocument();
  expect(
    screen.getByRole("option", { name: "Author", exact: true })
  ).toBeInTheDocument();
});

test("clicking the selected option toggles the direction", async () => {
  render(<SortHarness initialSort={{ by: "title", direction: "asc" }} />);
  openMenu();
  fireEvent.click(
    await screen.findByRole("option", { name: "Title, ascending", exact: true })
  );
  expect(trigger()).toHaveAccessibleName("Sort by: Title, descending");
});

test("toggling twice returns to the original direction", async () => {
  render(<SortHarness initialSort={{ by: "title", direction: "asc" }} />);
  openMenu();
  fireEvent.click(
    await screen.findByRole("option", { name: "Title, ascending", exact: true })
  );
  expect(trigger()).toHaveAccessibleName("Sort by: Title, descending");
  openMenu();
  fireEvent.click(
    await screen.findByRole("option", {
      name: "Title, descending",
      exact: true,
    })
  );
  expect(trigger()).toHaveAccessibleName("Sort by: Title, ascending");
});

test("selecting another option switches the key and starts ascending", async () => {
  render(<SortHarness initialSort={{ by: "title", direction: "des" }} />);
  openMenu();
  fireEvent.click(
    await screen.findByRole("option", { name: "Author", exact: true })
  );
  expect(trigger()).toHaveAccessibleName("Sort by: Author, ascending");
});

test("the keyboard opens the sort list", async () => {
  render(<SortHarness initialSort={{ by: "dateAdded", direction: "asc" }} />);
  fireEvent.keyDown(trigger(), { key: "Enter" });
  expect(
    await screen.findByRole("option", { name: "Author", exact: true })
  ).toBeInTheDocument();
});
