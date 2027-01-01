import {
  computeFlipDeltas,
  computeMovedKeys,
  tileKey,
} from "./regroupFlip";

const rect = (top, left, width = 200, height = 300) => ({
  top,
  left,
  width,
  height,
});

const snap = (tiles, sections, tileSection) => ({
  tiles: new Map(tiles),
  sections,
  tileSection: new Map(Object.entries(tileSection)),
});

const shelf = (books) => ({ items: books, total_items: books.length });

const book = (_id) => ({ _id });

const libraryOf = (shelves) => ({
  Reading: shelf(shelves.Reading ?? []),
  Paused: shelf(shelves.Paused ?? []),
  Planning: shelf(shelves.Planning ?? []),
  Dropped: shelf(shelves.Dropped ?? []),
  Finished: shelf(shelves.Finished ?? []),
});

test("tileKey prefers _id, then isbn, then xId", () => {
  expect(tileKey({ _id: "id-1", isbn: "isbn-1", xId: "x-1" })).toBe("id-1");
  expect(tileKey({ isbn: "isbn-1", xId: "x-1" })).toBe("isbn-1");
  expect(tileKey({ xId: "x-1" })).toBe("x-1");
});

test("a book moving between shelves is reported as moved", () => {
  const prev = libraryOf({ Reading: [book("a"), book("b")] });
  const next = libraryOf({ Reading: [book("b")], Finished: [book("a")] });
  expect(computeMovedKeys(prev, next)).toEqual(new Set(["a"]));
});

test("a bulk regroup reports every moved book", () => {
  const prev = libraryOf({ Reading: [book("a"), book("b"), book("c")] });
  const next = libraryOf({
    Reading: [book("c")],
    Paused: [book("a"), book("b")],
  });
  expect(computeMovedKeys(prev, next)).toEqual(new Set(["a", "b"]));
});

test("reordering within a shelf moves nothing", () => {
  const prev = libraryOf({ Reading: [book("a"), book("b")] });
  const next = libraryOf({ Reading: [book("b"), book("a")] });
  expect(computeMovedKeys(prev, next)).toEqual(new Set());
});

test("added and removed books are not moves", () => {
  const prev = libraryOf({ Reading: [book("a"), book("b")] });
  const next = libraryOf({ Reading: [book("b"), book("c")] });
  expect(computeMovedKeys(prev, next)).toEqual(new Set());
});

test("the first library paint moves nothing", () => {
  const next = libraryOf({ Reading: [book("a")] });
  expect(computeMovedKeys(null, next)).toEqual(new Set());
  expect(computeMovedKeys(undefined, next)).toEqual(new Set());
  expect(computeMovedKeys(libraryOf({}), next)).toEqual(new Set());
});

test("a tile in a stationary section gets its plain viewport delta", () => {
  const prev = snap(
    [["a", rect(100, 100)]],
    [rect(0, 0, 800, 400)],
    { a: 0 }
  );
  const next = snap(
    [["a", rect(300, 150)]],
    [rect(0, 0, 800, 400)],
    { a: 0 }
  );
  const { tiles, sections } = computeFlipDeltas(prev, next);
  expect(sections).toEqual([]);
  expect(tiles).toEqual([{ key: "a", dx: -50, dy: -200 }]);
});

test("a tile's delta subtracts its section's delta so the section is not counted twice", () => {
  const prev = snap(
    [
      ["a", rect(200, 100)],
      ["b", rect(500, 0)],
    ],
    [rect(0, 0), rect(100, 0), rect(400, 0)],
    { a: 1, b: 2 }
  );
  const next = snap(
    [
      ["a", rect(150, 120)],
      ["b", rect(500, 0)],
    ],
    [rect(0, 0), rect(0, 0), rect(400, 0)],
    { a: 1, b: 2 }
  );
  const { tiles, sections } = computeFlipDeltas(prev, next);
  expect(sections).toEqual([{ index: 1, dx: 0, dy: 100 }]);
  expect(tiles).toEqual([{ key: "a", dx: -20, dy: -50 }]);
});

test("a tile that rides exactly with a moved section gets no transform", () => {
  const prev = snap([["a", rect(200, 0)]], [rect(0, 0)], { a: 0 });
  const next = snap([["a", rect(100, 0)]], [rect(-100, 0)], { a: 0 });
  const { tiles, sections } = computeFlipDeltas(prev, next);
  expect(sections).toEqual([{ index: 0, dx: 0, dy: 100 }]);
  expect(tiles).toEqual([]);
});

test("sub-pixel tile movement is skipped and 1px is kept", () => {
  const prev = snap(
    [
      ["tiny", rect(100, 0)],
      ["edge", rect(100, 0)],
    ],
    [rect(0, 0, 800, 400)],
    { tiny: 0, edge: 0 }
  );
  const next = snap(
    [
      ["tiny", rect(99.6, 0.5)],
      ["edge", rect(99, 0)],
    ],
    [rect(0, 0, 800, 400)],
    { tiny: 0, edge: 0 }
  );
  const { tiles } = computeFlipDeltas(prev, next);
  expect(tiles).toEqual([{ key: "edge", dx: 0, dy: 1 }]);
});

test("sub-pixel section movement is skipped", () => {
  const prev = snap([], [rect(0, 0), rect(100, 0)], {});
  const next = snap([], [rect(0, 0), rect(99.5, 0)], {});
  expect(computeFlipDeltas(prev, next).sections).toEqual([]);
});

test("tiles missing on either side are skipped", () => {
  const prev = snap(
    [
      ["gone", rect(100, 0)],
      ["stay", rect(100, 0)],
    ],
    [rect(0, 0, 800, 400)],
    { gone: 0, stay: 0 }
  );
  const next = snap(
    [
      ["fresh", rect(300, 0)],
      ["stay", rect(200, 0)],
    ],
    [rect(0, 0, 800, 400)],
    { fresh: 0, stay: 0 }
  );
  const { tiles } = computeFlipDeltas(prev, next);
  expect(tiles).toEqual([{ key: "stay", dx: 0, dy: -100 }]);
});

test("tiles with a zero-area rect are skipped", () => {
  const hidden = { top: 0, left: 0, width: 0, height: 0 };
  const prev = snap(
    [
      ["a", rect(100, 0)],
      ["b", hidden],
      ["c", rect(100, 0)],
    ],
    [rect(0, 0, 800, 400)],
    { a: 0, b: 0, c: 0 }
  );
  const next = snap(
    [
      ["a", rect(300, 0)],
      ["b", rect(300, 0)],
      ["c", hidden],
    ],
    [rect(0, 0, 800, 400)],
    { a: 0, b: 0, c: 0 }
  );
  const { tiles } = computeFlipDeltas(prev, next);
  expect(tiles).toEqual([{ key: "a", dx: 0, dy: -200 }]);
});
