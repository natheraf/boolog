process.env.JWT_SECRET_KEY = "authjwt-test-secret";

require("../../tests/helpers/slowBufferShim");

const { test } = require("node:test");
const assert = require("node:assert/strict");
const { once } = require("node:events");
const express = require("express");
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");
const config = require("../config/auth.config.js");
const authJwt = require("./authJwt.js");

const LOCAL_USER_ID = "42";
const USER_ID = "507f1f77bcf86cd799439011";
const COOKIE_PARSER_SECRET = "cookie-parser-test-secret";
const SESSION_COOKIE_NAME = "507f1f77bcf86cd799439011";

const signToken = (userRole) =>
  jwt.sign({ userId: USER_ID, userRole }, config.secret, {
    algorithm: "HS256",
    expiresIn: "7d",
  });

const createRes = () => {
  const res = {
    statusCode: null,
    payload: undefined,
    clearCookie: () => res,
    status(code) {
      res.statusCode = code;
      return res;
    },
    send(payload) {
      res.payload = payload;
      return res;
    },
  };
  return res;
};

const runSignupAuthorization = (token, targetRole) => {
  const req = {
    body: targetRole === undefined ? {} : { role: targetRole },
    query: token ? { localUserId: LOCAL_USER_ID } : {},
    signedCookies: token ? { [LOCAL_USER_ID]: token } : {},
    cookies: {},
  };
  const res = createRes();
  let nextCalled = false;
  authJwt.creatingAccountVerifyToken(req, res, () => {
    authJwt.authorizedToCreateUser(req, res, () => {
      nextCalled = true;
    });
  });
  return { req, res, nextCalled };
};

const assertDenied = (res, nextCalled, message) => {
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 400);
  assert.equal(res.payload.message, message);
};

const startSignupApp = async () => {
  const app = express();
  app.use(cookieParser(COOKIE_PARSER_SECRET));
  app.use(express.json());
  app.get("/seed-session", (req, res) => {
    res.cookie(SESSION_COOKIE_NAME, "session-token", { signed: true }).send("seeded");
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
      return name === SESSION_COOKIE_NAME && value.startsWith("s:");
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

test("anonymous signup can create a user account", () => {
  const { req, nextCalled } = runSignupAuthorization(undefined, "user");
  assert.equal(nextCalled, true);
  assert.equal(req.body.role, "user");
});

test("anonymous signup is forced to the user role even when asking for more", () => {
  const { req, nextCalled } = runSignupAuthorization(undefined, "admin");
  assert.equal(nextCalled, true);
  assert.equal(req.body.role, "user");
});

test("anonymous requester cannot create admin or super_admin accounts", () => {
  for (const targetRole of ["admin", "super_admin"]) {
    const req = { body: { role: targetRole }, userRole: null };
    const res = createRes();
    let nextCalled = false;
    authJwt.authorizedToCreateUser(req, res, () => {
      nextCalled = true;
    });
    assertDenied(res, nextCalled, "Incorrect role for creating user");
  }
});

const CREATE_MATRIX = {
  user: { user: true, admin: false, super_admin: false },
  admin: { user: true, admin: true, super_admin: false },
  super_admin: { user: true, admin: true, super_admin: true },
};

for (const [signedInRole, targets] of Object.entries(CREATE_MATRIX)) {
  for (const [targetRole, allowed] of Object.entries(targets)) {
    test(`${signedInRole} creating a ${targetRole} account is ${allowed ? "allowed" : "denied"}`, () => {
      const { res, nextCalled } = runSignupAuthorization(
        signToken(signedInRole),
        targetRole
      );
      if (allowed) {
        assert.equal(nextCalled, true);
        assert.equal(res.statusCode, null);
      } else {
        assertDenied(res, nextCalled, "Incorrect role for creating user");
      }
    });
  }
}

test("missing target role is rejected", () => {
  const { res, nextCalled } = runSignupAuthorization(
    signToken("super_admin"),
    undefined
  );
  assertDenied(res, nextCalled, "Missing role for creating user");
});

test("super_admin cannot create a role outside ROLES", () => {
  const { res, nextCalled } = runSignupAuthorization(
    signToken("super_admin"),
    "wizard"
  );
  assertDenied(res, nextCalled, "Incorrect role for creating user");
});

test("invalid token falls back to the anonymous path", () => {
  const { req, nextCalled } = runSignupAuthorization("not-a-jwt", "user");
  assert.equal(nextCalled, true);
  assert.equal(req.body.role, "user");
});

test("token without a userRole claim carries no privilege", () => {
  const noRoleToken = jwt.sign({ userId: USER_ID }, config.secret, {
    algorithm: "HS256",
    expiresIn: "7d",
  });
  const userCase = runSignupAuthorization(noRoleToken, "user");
  assert.equal(userCase.nextCalled, true);
  for (const targetRole of ["admin", "super_admin"]) {
    const { res, nextCalled } = runSignupAuthorization(noRoleToken, targetRole);
    assertDenied(res, nextCalled, "Incorrect role for creating user");
  }
});

test("verifyToken exposes the signed userRole claim", () => {
  const req = {
    query: { localUserId: LOCAL_USER_ID },
    body: {},
    signedCookies: { [LOCAL_USER_ID]: signToken("admin") },
  };
  const res = createRes();
  let nextCalled = false;
  authJwt.verifyToken(req, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, true);
  assert.equal(req.userRole, "admin");
  assert.equal(req.userId, USER_ID);
});

test("verifyToken rejects requests without a token", () => {
  const req = {
    query: { localUserId: LOCAL_USER_ID },
    body: {},
    signedCookies: {},
  };
  const res = createRes();
  let nextCalled = false;
  authJwt.verifyToken(req, res, () => {
    nextCalled = true;
  });
  assert.equal(nextCalled, false);
  assert.equal(res.statusCode, 403);
});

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
    body: JSON.stringify({ localUserId: SESSION_COOKIE_NAME }),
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
    body: JSON.stringify({ localUserId: SESSION_COOKIE_NAME }),
  });
  assert.equal(response.status, 200);
  assert.equal(app.state.nextCalls, 1);
  assert.equal(app.state.lastReq.userRole, null);
  assert.equal(app.state.lastReq.body.role, "user");
});
