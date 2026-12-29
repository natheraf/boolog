export const DEFAULT_BOOK_SORT = { by: "dateAdded", direction: "asc" };

export const defaultShelfSorts = (statuses) =>
  Object.fromEntries(
    statuses.map((status) => [status, { ...DEFAULT_BOOK_SORT }])
  );

const getDateAdded = (book) => book._dateAdded ?? book._lastUpdated ?? 0;

const getTitle = (book) => book.title ?? "";

const getAuthor = (book) =>
  Array.isArray(book.authors) ? (book.authors[0] ?? "") : (book.authors ?? "");

const dateComparator = (dir, get) => (a, b) =>
  dir === "asc" ? get(a) - get(b) : get(b) - get(a);

const localeComparator = (dir, get) => (a, b) =>
  dir === "asc" ? get(a).localeCompare(get(b)) : get(b).localeCompare(get(a));

const sortStrategies = {
  dateAdded: { get: getDateAdded, compare: dateComparator },
  title: { get: getTitle, compare: localeComparator },
  author: { get: getAuthor, compare: localeComparator },
};

export const sortLibraryBooks = (books, sort) => {
  const strategy = sortStrategies[sort?.by];
  if (strategy === undefined) {
    return [...books];
  }
  return [...books].sort(strategy.compare(sort.direction, strategy.get));
};