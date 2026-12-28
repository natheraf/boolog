import { computeReadingProgress } from "./progress";

const spine = [
  { label: "Chapter 1", wordCount: 100 },
  { label: "Chapter 2", wordCount: 200 },
  { label: "Chapter 3", wordCount: 300 },
  { label: "End", wordCount: 0 },
];

test("weights progress by words read in each spine entry", () => {
  const res = computeReadingProgress({
    progress: { spine: 1, part: 0.5 },
    spine,
    totalWords: 600,
  });
  expect(res.percent).toBe(33);
  expect(res.chapterLabel).toBe("Chapter 2");
});

test("reaches 100% on the last entry", () => {
  const res = computeReadingProgress({
    progress: { spine: 3, part: 0 },
    spine,
    totalWords: 600,
  });
  expect(res.percent).toBe(100);
});

test("clamps progress past the end of the spine", () => {
  const res = computeReadingProgress({
    progress: { spine: 99, part: 5 },
    spine,
    totalWords: 600,
  });
  expect(res.percent).toBe(100);
  expect(res.chapterLabel).toBe("End");
});

test("clamps negative progress to 0%", () => {
  const res = computeReadingProgress({
    progress: { spine: -2, part: -1 },
    spine,
    totalWords: 600,
  });
  expect(res.percent).toBe(0);
  expect(res.chapterLabel).toBe("Chapter 1");
});

test("falls back to spine position when total words are unknown", () => {
  const res = computeReadingProgress({
    progress: { spine: 1, part: 0 },
    spine,
    totalWords: 0,
  });
  expect(res.percent).toBe(25);
});

test("treats missing word counts as zero", () => {
  const res = computeReadingProgress({
    progress: { spine: 1, part: 1 },
    spine: [{ label: "A", wordCount: 5 }, { label: "B" }],
    totalWords: 20,
  });
  expect(res.percent).toBe(25);
});

test("returns null when the spine is missing or empty", () => {
  expect(
    computeReadingProgress({ progress: { spine: 0, part: 0 }, spine: [], totalWords: 100 })
  ).toBeNull();
  expect(
    computeReadingProgress({ progress: { spine: 0, part: 0 }, spine: undefined, totalWords: 100 })
  ).toBeNull();
});