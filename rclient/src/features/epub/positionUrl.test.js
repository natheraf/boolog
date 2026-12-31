import { parsePositionFromSearchParams } from "./positionUrl";

const parse = (query, spineLength = 10) =>
  parsePositionFromSearchParams(new URLSearchParams(query), spineLength);

test("parses a valid position", () => {
  expect(parse("spine=3&part=0.42")).toEqual({ spine: 3, part: 0.42 });
});

test("accepts boundary positions", () => {
  expect(parse("spine=0&part=0")).toEqual({ spine: 0, part: 0 });
  expect(parse("spine=9&part=1")).toEqual({ spine: 9, part: 1 });
  expect(parse("spine=9&part=0.999999")).toEqual({
    spine: 9,
    part: 0.999999,
  });
});

test("returns null when a param is missing", () => {
  expect(parse("")).toBeNull();
  expect(parse("spine=3")).toBeNull();
  expect(parse("part=0.5")).toBeNull();
});

test("returns null for empty values", () => {
  expect(parse("spine=&part=")).toBeNull();
  expect(parse("spine=3&part=")).toBeNull();
});

test("returns null for a non-integer or out-of-range spine", () => {
  expect(parse("spine=1.5&part=0.5")).toBeNull();
  expect(parse("spine=-1&part=0.5")).toBeNull();
  expect(parse("spine=10&part=0.5")).toBeNull();
  expect(parse("spine=abc&part=0.5")).toBeNull();
});

test("returns null for an invalid part", () => {
  expect(parse("spine=3&part=abc")).toBeNull();
  expect(parse("spine=3&part=-0.1")).toBeNull();
  expect(parse("spine=3&part=1.1")).toBeNull();
});