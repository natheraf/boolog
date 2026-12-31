import { coercePublishYear } from "./publishYear";

test("coerces full ISO publish dates to the year", () => {
  expect(coercePublishYear("2018-12-01T03:00:22+00:00")).toBe(2018);
  expect(coercePublishYear("1973-01-17T03:00:00+00:00")).toBe(1973);
  expect(coercePublishYear("2010-05-01")).toBe(2010);
  expect(coercePublishYear("2001-03-20")).toBe(2001);
});

test("coerces bare years, numbers, and padded strings", () => {
  expect(coercePublishYear("2018")).toBe(2018);
  expect(coercePublishYear(1925)).toBe(1925);
  expect(coercePublishYear("2003")).toBe(2003);
  expect(coercePublishYear(" 2018 ")).toBe(2018);
  expect(coercePublishYear(1999.7)).toBe(1999);
});

test("treats sentinel epoch dates as no year", () => {
  expect(coercePublishYear("0101-01-01T00:00:00+00:00")).toBeNull();
  expect(coercePublishYear("0001-01-01")).toBeNull();
  expect(coercePublishYear("0000")).toBeNull();
});

test("returns null for empty, garbage, and out-of-range values", () => {
  expect(coercePublishYear(null)).toBeNull();
  expect(coercePublishYear(undefined)).toBeNull();
  expect(coercePublishYear("")).toBeNull();
  expect(coercePublishYear("not-a-year")).toBeNull();
  expect(coercePublishYear("0")).toBeNull();
  expect(coercePublishYear(-1)).toBeNull();
  expect(coercePublishYear("-2018")).toBeNull();
  expect(coercePublishYear("99999999")).toBeNull();
  expect(coercePublishYear(NaN)).toBeNull();
  expect(coercePublishYear(Infinity)).toBeNull();
  expect(coercePublishYear({})).toBeNull();
  expect(coercePublishYear(new Date("2018-01-01"))).toBeNull();
});

test("accepts the plausible year boundaries", () => {
  expect(coercePublishYear(999)).toBeNull();
  expect(coercePublishYear(1000)).toBe(1000);
  expect(coercePublishYear(9999)).toBe(9999);
  expect(coercePublishYear(10000)).toBeNull();
});
