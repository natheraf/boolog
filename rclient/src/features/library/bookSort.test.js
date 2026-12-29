import {
  DEFAULT_BOOK_SORT,
  defaultShelfSorts,
  sortLibraryBooks,
} from "./bookSort";

test("default sort puts the earliest added book first", () => {
  const books = [
    { _id: "middle", _dateAdded: 200 },
    { _id: "early", _dateAdded: 100 },
    { _id: "latest", _dateAdded: 300 },
  ];
  const res = sortLibraryBooks(books, DEFAULT_BOOK_SORT);
  expect(res.map((book) => book._id)).toEqual(["early", "middle", "latest"]);
});

test("descending direction reverses the date added order", () => {
  const books = [
    { _id: "early", _dateAdded: 100 },
    { _id: "latest", _dateAdded: 300 },
  ];
  const res = sortLibraryBooks(books, {
    by: "dateAdded",
    direction: "des",
  });
  expect(res.map((book) => book._id)).toEqual(["latest", "early"]);
});

test("books added before _dateAdded existed fall back to _lastUpdated", () => {
  const books = [
    { _id: "legacy", _lastUpdated: 100 },
    { _id: "recent", _dateAdded: 50 },
  ];
  const res = sortLibraryBooks(books, DEFAULT_BOOK_SORT);
  expect(res.map((book) => book._id)).toEqual(["recent", "legacy"]);
});

test("title sort is alphabetical and not case sensitive", () => {
  const books = [
    { _id: "z", title: "zebra" },
    { _id: "a", title: "Apple" },
    { _id: "m", title: "mango" },
  ];
  const res = sortLibraryBooks(books, { by: "title", direction: "asc" });
  expect(res.map((book) => book._id)).toEqual(["a", "m", "z"]);
});

test("author sort uses the first author and accepts string authors", () => {
  const books = [
    { _id: "z", authors: ["Zed"] },
    { _id: "a", authors: ["Ada"] },
    { _id: "m", authors: "Linus" },
  ];
  const res = sortLibraryBooks(books, { by: "author", direction: "asc" });
  expect(res.map((book) => book._id)).toEqual(["a", "m", "z"]);
});

test("unknown sort keys leave the order untouched", () => {
  const books = [
    { _id: "b", title: "B" },
    { _id: "a", title: "A" },
  ];
  const res = sortLibraryBooks(books, { by: "publisher", direction: "asc" });
  expect(res.map((book) => book._id)).toEqual(["b", "a"]);
});

test("sorting returns a new array without mutating the input", () => {
  const books = [
    { _id: "b", _dateAdded: 2 },
    { _id: "a", _dateAdded: 1 },
  ];
  const res = sortLibraryBooks(books, DEFAULT_BOOK_SORT);
  expect(res).not.toBe(books);
  expect(books.map((book) => book._id)).toEqual(["b", "a"]);
});

test("defaultShelfSorts gives every shelf the default sort", () => {
  const res = defaultShelfSorts(["Reading", "Paused", "Finished"]);
  expect(res).toEqual({
    Reading: DEFAULT_BOOK_SORT,
    Paused: DEFAULT_BOOK_SORT,
    Finished: DEFAULT_BOOK_SORT,
  });
});

test("each shelf's default sort is its own object", () => {
  const res = defaultShelfSorts(["Reading", "Paused"]);
  expect(res.Reading).not.toBe(res.Paused);
  res.Reading.by = "title";
  expect(res.Paused).toEqual(DEFAULT_BOOK_SORT);
});

test("defaultShelfSorts of an empty list is an empty map", () => {
  expect(defaultShelfSorts([])).toEqual({});
});
