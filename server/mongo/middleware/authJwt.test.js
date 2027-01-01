process.env.JWT_SECRET_KEY = "authjwt-test-secret";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const cookieParser = require("cookie-parser");
const authJwt = require("./authJwt.js");

const COOKIE_PARSER_SECRET = "cookie-parser-test-secret";
const LOCAL_USER_ID = "507f1f77bcf86cd799439011";

const startSignupApp = async () => {
  const app = express();
  app.use(cookieParser(COOKIE_PARSER_SECRET));
  app.use(express.json());
  app.get("/seed-session", (req, res) => {
    res.cookie(LOCAL_USER_ID, "session-token", { signed: true }).send("seeded");
  });
  const state = { nextCalls: 0, lastReq: null };
  app.post(
    "/api/auth/signup",
    authJwt.creatingAccountVerifyToken,
    (req, res) => {
      state.nextCalls += 1;
      state.lastReq = req;
      res.status(200).json({ message: "signup route reached" });
    }
  );
  const server = app.listen(0);
  await once(server, "listening");
  return {
    port: server.address().port,
    state,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
};

const seedSessionCookie = async (port) => {
  const response = await fetch(`http://127.0.0.1:${port}/seed-session`);
  const sessionPair = response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .find((pair) => {
      const separator = pair.indexOf("=");
      const name = pair.slice(0, separator);
      const value = decodeURIComponent(pair.slice(separator + 1));
      return name === LOCAL_USER_ID && value.startsWith("s:");
    });
  assert.ok(sessionPair, "seed route must set a signed session cookie");
  return sessionPair;
};

const tamperSessionCookie = (pair) => {
  const separator = pair.indexOf("=");
  const value = decodeURIComponent(pair.slice(separator + 1));
  const tampered = value.replace("s:session-token.", "s:tampered-token.");
  assert.notEqual(tampered, value, "tampering must change the cookie payload");
  return `${pair.slice(0, separator)}=${encodeURIComponent(tampered)}`;
};

test("tampered signed cookie is rejected with 403 and never reaches the signup route", async (t) => {
  const app = await startSignupApp();
  t.after(app.close);
  const tamperedCookie = tamperSessionCookie(
    await seedSessionCookie(app.port)
  );
  const response = await fetch(`http://127.0.0.1:${app.port}/api/auth/signup`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: tamperedCookie,
    },
    body: JSON.stringify({ localUserId: LOCAL_USER_ID }),
  });
  assert.equal(response.status, 403);
  assert.deepEqual(await response.json(), { message: "Cookie tampered" });
  assert.equal(app.state.nextCalls, 0);
});

test("anonymous signup without cookies still reaches the route as role user", async (t) => {
  const app = await startSignupApp();
  t.after(app.close);
  const response = await fetch(`http://127.0.0.1:${app.port}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ localUserId: LOCAL_USER_ID }),
  });
  assert.equal(response.status, 200);
  assert.equal(app.state.nextCalls, 1);
  assert.equal(app.state.lastReq.userRoleId, 3);
  assert.equal(app.state.lastReq.body.role, "user");
});