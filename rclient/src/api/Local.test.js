import { defaultDisplayOptions, persistedDisplayOptions } from "./Local";

test("persistedDisplayOptions drops the session-only showHighlights key", () => {
  const persisted = persistedDisplayOptions({
    ...defaultDisplayOptions,
    showHighlights: false,
    view: "scroll",
  });
  expect(persisted.showHighlights).toBeUndefined();
  expect(persisted.view).toBe("scroll");
  expect(
    persisted.showPageNavigator
  ).toBe(defaultDisplayOptions.showPageNavigator);
});

test("persistedDisplayOptions tolerates a missing display options object", () => {
  expect(persistedDisplayOptions(undefined)).toEqual({});
});

test("the reader always starts showing highlights, even when a stored record hides them", () => {
  const stored = { ...defaultDisplayOptions, showHighlights: false };
  const readerOptions = {
    ...defaultDisplayOptions,
    ...persistedDisplayOptions(stored),
  };
  expect(readerOptions.showHighlights).toBe(true);
  expect(readerOptions.showHighlights).not.toBe(stored.showHighlights);
});