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

test("author sort breaks ties by title ascending", () => {
  const books = [
    { _id: "solaris", authors: ["Herbert"], title: "Solaris" },
    { _id: "dune", authors: ["Herbert"], title: "Dune" },
  ];
  const res = sortLibraryBooks(books, { by: "author", direction: "asc" });
  expect(res.map((book) => book._id)).toEqual(["dune", "solaris"]);
});

test("author sort tiebreak follows the sort direction", () => {
  const books = [
    { _id: "dune", authors: ["Herbert"], title: "Dune" },
    { _id: "solaris", authors: ["Herbert"], title: "Solaris" },
  ];
  const res = sortLibraryBooks(books, { by: "author", direction: "des" });
  expect(res.map((book) => book._id)).toEqual(["solaris", "dune"]);
});

test("title sort orders embedded numbers naturally", () => {
  const books = [
    { _id: "vol100", title: "xyz vol 100" },
    { _id: "vol13", title: "xyz vol 13" },
    { _id: "vol2", title: "xyz vol 2" },
  ];
  const res = sortLibraryBooks(books, { by: "title", direction: "asc" });
  expect(res.map((book) => book._id)).toEqual(["vol2", "vol13", "vol100"]);
});

test("author tiebreak orders embedded numbers naturally", () => {
  const books = [
    { _id: "vol13", authors: ["Seq"], title: "xyz vol 13" },
    { _id: "vol2", authors: ["Seq"], title: "xyz vol 2" },
  ];
  const res = sortLibraryBooks(books, { by: "author", direction: "asc" });
  expect(res.map((book) => book._id)).toEqual(["vol2", "vol13"]);
});

test("publish year sort handles numbers, strings and missing years", () => {
  const books = [
    { _id: "date-string", publish_year: "2010-05-01" },
    { _id: "number", publish_year: 1925 },
    { _id: "year-string", publish_year: "2003" },
    { _id: "missing" },
  ];
  const res = sortLibraryBooks(books, { by: "publishYear", direction: "asc" });
  expect(res.map((book) => book._id)).toEqual([
    "missing",
    "number",
    "year-string",
    "date-string",
  ]);
});

test("books without a usable publish year sort as zero", () => {
  const books = [
    { _id: "garbage", publish_year: "not-a-year" },
    { _id: "known", publish_year: 2003 },
  ];
  const asc = sortLibraryBooks(books, { by: "publishYear", direction: "asc" });
  expect(asc.map((book) => book._id)).toEqual(["garbage", "known"]);
  const des = sortLibraryBooks(books, { by: "publishYear", direction: "des" });
  expect(des.map((book) => book._id)).toEqual(["known", "garbage"]);
});

test("sentinel epoch publish years sort with missing years, not as year 101", () => {
  const books = [
    { _id: "sentinel", publish_year: "0101-01-01T00:00:00+00:00" },
    { _id: "missing" },
    { _id: "known", publish_year: 2003 },
  ];
  const asc = sortLibraryBooks(books, { by: "publishYear", direction: "asc" });
  expect(asc.map((book) => book._id)).toEqual(["sentinel", "missing", "known"]);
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
