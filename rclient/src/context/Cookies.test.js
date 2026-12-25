import { parseCookies } from "./Cookies";

// Signed cookie the server sets on sign-in: userInfo_<id>=s:j:<urlencoded JSON>.<sig>
const BOOLOG_USER_INFO_COOKIE =
  "userInfo_1=s%3Aj%3A%7B%22name%22%3A%22Preview%20Verify%22%2C%22email%22%3A%22reader%40example.com%22%2C%22profilePicture%22%3Anull%7D.eMjFa7%2BSj3rc91TfTes4f6KhP9LECvJpTEeulp%2F3uBo";

const EXPECTED_USER_INFO = {
  name: "Preview Verify",
  email: "reader@example.com",
  profilePicture: null,
};

test("parses Boolog's signed userInfo cookie", () => {
  const cookies = parseCookies(BOOLOG_USER_INFO_COOKIE);
  expect(cookies.userInfo_1).toEqual(EXPECTED_USER_INFO);
});

test("ignores cookies other apps set on the same host", () => {
  const foreignCookies =
    "grafana_session=eNzqLk9x8v3pQ2rS5tW7; grafana_session_expiry=1798058783; extension.pref=a.b.c";
  const cookies = parseCookies(
    `${BOOLOG_USER_INFO_COOKIE}; ${foreignCookies}`
  );
  expect(cookies.userInfo_1).toEqual(EXPECTED_USER_INFO);
  expect(cookies.grafana_session).toBeUndefined();
  expect(cookies["extension.pref"]).toBeUndefined();
});

test("parses Boolog cookies when a foreign cookie comes first", () => {
  const cookies = parseCookies(
    `grafana_session=eNzqLk9x8v3pQ2rS5tW7; ${BOOLOG_USER_INFO_COOKIE}`
  );
  expect(cookies.userInfo_1).toEqual(EXPECTED_USER_INFO);
});