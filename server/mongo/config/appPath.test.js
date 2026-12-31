const { test } = require("node:test");
const assert = require("node:assert/strict");
const { appPathPrefix } = require("./appPath.config.js");

test("appPathPrefix defaults to / when COOKIE_PATH is unset or empty", () => {
  delete process.env.COOKIE_PATH;
  assert.equal(appPathPrefix(), "/");
  process.env.COOKIE_PATH = "";
  assert.equal(appPathPrefix(), "/");
  delete process.env.COOKIE_PATH;
});

test("appPathPrefix uses COOKIE_PATH as the prefix, trailing slash included", () => {
  process.env.COOKIE_PATH = "/";
  assert.equal(appPathPrefix(), "/");
  process.env.COOKIE_PATH = "/2/";
  assert.equal(appPathPrefix(), "/2/");
  delete process.env.COOKIE_PATH;
});