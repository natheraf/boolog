export const DEFAULT_BOOK_SORT = { by: "dateAdded", direction: "asc" };

export const defaultShelfSorts = (statuses) =>
  Object.fromEntries(
    statuses.map((status) => [status, { ...DEFAULT_BOOK_SORT }])
  );

const getDateAdded = (book) => book._dateAdded ?? book._lastUpdated ?? 0;

const getTitle = (book) => book.title ?? "";

const getAuthor = (book) =>
  Array.isArray(book.authors) ? (book.authors[0] ?? "") : (book.authors ?? "");

const getPublishYear = (book) => {
  const year = parseInt(book.publish_year, 10);
  return Number.isFinite(year) ? year : 0;
};

const dateComparator = (dir, keys) => (a, b) => {
  for (const get of keys) {
    const result = dir === "asc" ? get(a) - get(b) : get(b) - get(a);
    if (result !== 0) {
      return result;
    }
  }
  return 0;
};

const localeComparator = (dir, keys) => (a, b) => {
  for (const get of keys) {
    const result =
      dir === "asc"
        ? get(a).localeCompare(get(b), undefined, { numeric: true })
        : get(b).localeCompare(get(a), undefined, { numeric: true });
    if (result !== 0) {
      return result;
    }
  }
  return 0;
};

const sortStrategies = {
  dateAdded: { keys: [getDateAdded], compare: dateComparator },
  title: { keys: [getTitle], compare: localeComparator },
  author: { keys: [getAuthor, getTitle], compare: localeComparator },
  publishYear: { keys: [getPublishYear], compare: dateComparator },
};

export const sortLibraryBooks = (books, sort) => {
  const strategy = sortStrategies[sort?.by];
  if (strategy === undefined) {
    return [...books];
  }
  return [...books].sort(strategy.compare(sort.direction, strategy.keys));
};