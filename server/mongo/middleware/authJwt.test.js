process.env.JWT_SECRET_KEY = "authjwt-test-secret";

const { test } = require("node:test");
const assert = require("node:assert/strict");
const jwt = require("jsonwebtoken");
const config = require("../config/auth.config.js");
const authJwt = require("./authJwt.js");

const LOCAL_USER_ID = "42";
const USER_ID = "507f1f77bcf86cd799439011";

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