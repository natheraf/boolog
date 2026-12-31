// 1000: the lowest plausible book year; sentinels like 0101-01-01 fall below.
const MIN_PUBLISH_YEAR = 1000;
const MAX_PUBLISH_YEAR = 9999;

export const coercePublishYear = (value) => {
  if (value === null || value === undefined) {
    return null;
  }
  const year = parseInt(String(value).trim(), 10);
  if (
    !Number.isFinite(year) ||
    year < MIN_PUBLISH_YEAR ||
    year > MAX_PUBLISH_YEAR
  ) {
    return null;
  }
  return year;
};
