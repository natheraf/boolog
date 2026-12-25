export const END_PAGE_LABEL = "End";

const END_PAGE_ELEMENT =
  '<div id="inner-content" style="display:flex;align-items:center;justify-content:center;height:100%;"><h1>The End</h1></div>';

export const isEndPageEntry = (entry) =>
  entry?.isEndPage === true || entry?.label === END_PAGE_LABEL;

export const createEndPageEntry = (spine = []) => ({
  element: END_PAGE_ELEMENT,
  label: END_PAGE_LABEL,
  isEndPage: true,
  onGoingWordCount: spine.reduce(
    (accumulator, entry) => accumulator + (entry.wordCount ?? 0),
    0
  ),
});

export const attachEndPage = (epubObject) => {
  const spine = epubObject?.spine;
  if (Array.isArray(spine) === false || spine.length === 0) {
    return epubObject;
  }
  if (isEndPageEntry(spine[spine.length - 1]) === true) {
    return epubObject;
  }
  return { ...epubObject, spine: [...spine, createEndPageEntry(spine)] };
};