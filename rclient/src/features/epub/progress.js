/**
 * Word-count weighted reading percent, same formula as the reader's SpineNavigator.
 */
export const computeReadingProgress = ({ progress, spine, totalWords }) => {
  if (Array.isArray(spine) === false || spine.length === 0) {
    return null;
  }
  const spineIndex = Math.min(
    Math.max(progress?.spine ?? 0, 0),
    spine.length - 1
  );
  const part = Math.min(Math.max(progress?.part ?? 0, 0), 1);
  let fraction;
  if (totalWords > 0) {
    const wordsRead =
      spine
        .slice(0, spineIndex)
        .reduce((accumulator, entry) => accumulator + (entry.wordCount ?? 0), 0) +
      (spine[spineIndex].wordCount ?? 0) * part;
    fraction = wordsRead / totalWords;
  } else {
    fraction = (spineIndex + part) / spine.length;
  }
  return {
    percent: Math.min(100, Math.max(0, Math.trunc(fraction * 100))),
    chapterLabel: spine[spineIndex]?.label ?? null,
  };
};