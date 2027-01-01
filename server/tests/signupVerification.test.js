process.env.JWT_SECRET_KEY = process.env.JWT_SECRET_KEY || "test-jwt-secret";
process.env.COOKIE_SECURE = "false";
process.env.MONGODB_URI =
  process.env.MONGODB_URI || "mongodb://localhost:27017";

const { test, before, after, beforeEach } = require("node:test");
const assert = require("node:assert/strict");
const { execFile } = require("node:child_process");
const { promisify } = require("node:util");
const path = require("node:path");
const express = require("express");
const cookieParser = require("cookie-parser");
const bcrypt = require("bcryptjs");

// The verification email is the only way a code leaves the server; the tests
// capture the link from a stubbed transporter instead of talking to SMTP.
const sentEmails = [];
const nodemailerPath = require.resolve("nodemailer");
require.cache[nodemailerPath] = {
  id: nodemailerPath,
  filename: nodemailerPath,
  loaded: true,
  exports: {
    createTransport: () => ({
      sendMail: (mail) => {
        sentEmails.push(mail);
        return Promise.resolve({ messageId: "test-message-id" });
      },
    }),
  },
};

const { getDatabase } = require("../mongo/database");

const app = express();
app.use(express.json());
app.use(cookieParser("test-cookie-secret"));
require("../mongo/routes/auth.routes")(app);

let server;
let baseUrl;

before(async () => {
  server = await new Promise((resolve) => {
    const listening = app.listen(0, () => resolve(listening));
  });
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server?.close();
  const db = await getDatabase("authentication");
  await db.client.close();
});

beforeEach(async () => {
  const db = await getDatabase("authentication");
  await db.collection("loginEmailCodes").deleteMany({});
  await db.collection("loginInfo").deleteMany({});
  sentEmails.length = 0;
});

const post = async (route, body) => {
  const res = await fetch(`${baseUrl}${route}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return { status: res.status, body: await res.json().catch(() => null) };
};

const codesFromLastEmail = () => {
  const html = sentEmails.at(-1).html;
  return {
    code: html.match(/[?&]code=([^&"]+)/)[1],
    codeId: html.match(/[?&]codeId=([^&"]+)/)[1],
  };
};

const signupAndCaptureCode = async (email, password) => {
  const res = await post("/api/auth/signup", {
    name: "Test User",
    email,
    password,
    active: true,
    localUserId: "local-user-1",
  });
  assert.equal(res.status, 200, `signup failed: ${JSON.stringify(res.body)}`);
  return codesFromLastEmail();
};

test("signup stores a hashed password in loginEmailCodes, never plaintext", async () => {
  const password = "correct-horse-battery-staple";
  const email = "hash-before-store@example.test";
  await signupAndCaptureCode(email, password);

  const db = await getDatabase("authentication");
  const record = await db.collection("loginEmailCodes").findOne({ email });
  assert.ok(record, "verification record should exist");
  assert.notEqual(record.body.password, password);
  assert.match(record.body.password, /^\$2[aby]\$/);
  assert.ok(
    record.createdAt instanceof Date,
    "record should carry createdAt so the TTL index can expire it"
  );
  assert.ok(
    !JSON.stringify(record).includes(password),
    "no field of the record may hold the plaintext password"
  );
});

test("checkcode completes the signup and the account signs in with its password", async () => {
  const password = "another-correct-horse";
  const email = "full-flow@example.test";
  const { code, codeId } = await signupAndCaptureCode(email, password);

  const db = await getDatabase("authentication");
  const record = await db.collection("loginEmailCodes").findOne({ email });
  const storedHash = record.body.password;

  const res = await post("/api/auth/signup/checkcode", {
    verificationId: codeId,
    verificationCode: code,
    localUserId: "local-user-1",
  });
  assert.equal(res.status, 200, `checkcode failed: ${JSON.stringify(res.body)}`);

  const user = await db.collection("loginInfo").findOne({ email });
  assert.ok(user, "user should be created");
  assert.equal(
    user.password,
    storedHash,
    "user should carry the hash stored at intake, not a re-hash"
  );
  assert.ok(bcrypt.compareSync(password, user.password));

  const leftover = await db
    .collection("loginEmailCodes")
    .findOne({ email });
  assert.equal(leftover, null, "verification record should be consumed");

  const signin = await post("/api/auth/signin", {
    email,
    password,
    localUserId: "local-user-1",
  });
  assert.equal(
    signin.status,
    200,
    `signin with the account password failed: ${JSON.stringify(signin.body)}`
  );
});

test("a wrong verification code is rejected and consumes the record", async () => {
  const { codeId } = await signupAndCaptureCode(
    "wrong-code@example.test",
    "wrong-code-pw"
  );
  const res = await post("/api/auth/signup/checkcode", {
    verificationId: codeId,
    verificationCode: "not-the-code",
    localUserId: "local-user-1",
  });
  assert.equal(res.status, 401);

  const db = await getDatabase("authentication");
  const leftover = await db
    .collection("loginEmailCodes")
    .findOne({ email: "wrong-code@example.test" });
  assert.equal(
    leftover,
    null,
    "codes are single-shot: a wrong-code attempt consumes the record"
  );
});

test("two concurrent submissions of the same code: exactly one succeeds", async () => {
  const email = "concurrent-signup@example.test";
  const { code, codeId } = await signupAndCaptureCode(
    email,
    "concurrent-pw"
  );

  const submit = () =>
    post("/api/auth/signup/checkcode", {
      verificationId: codeId,
      verificationCode: code,
      localUserId: "local-user-1",
    });

  const results = await Promise.all([submit(), submit()]);
  const statuses = results.map((result) => result.status).join(",");
  assert.equal(
    results.filter((result) => result.status === 200).length,
    1,
    `expected exactly one success, got statuses ${statuses}`
  );

  const db = await getDatabase("authentication");
  const userCount = await db
    .collection("loginInfo")
    .countDocuments({ email });
  assert.equal(userCount, 1, "the account should be created exactly once");
});

test("passwordless checkcode consumes the code atomically under concurrency", async () => {
  const email = "concurrent-passwordless@example.test";
  const send = await post("/api/auth/passwordless/sendcode", {
    email,
    role: "user",
    active: true,
    localUserId: "local-user-1",
  });
  assert.equal(send.status, 200, `sendcode failed: ${JSON.stringify(send.body)}`);
  const { code, codeId } = codesFromLastEmail();

  const submit = () =>
    post("/api/auth/passwordless/checkcode", {
      verificationId: codeId,
      verificationCode: code,
      localUserId: "local-user-1",
    });

  const results = await Promise.all([submit(), submit()]);
  const statuses = results.map((result) => result.status).join(",");
  assert.equal(
    results.filter((result) => result.status === 200).length,
    1,
    `expected exactly one success, got statuses ${statuses}`
  );

  const db = await getDatabase("authentication");
  const userCount = await db
    .collection("loginInfo")
    .countDocuments({ email });
  assert.equal(userCount, 1, "the account should be created exactly once");
});

test("an injected verificationId operator is rejected and consumes nothing", async () => {
  await signupAndCaptureCode(
    "injection-signup@example.test",
    "injection-signup-pw"
  );
  const res = await post("/api/auth/signup/checkcode", {
    verificationId: { $ne: "" },
    verificationCode: "garbage",
    localUserId: "local-user-1",
  });
  assert.equal(res.status, 400);
  const db = await getDatabase("authentication");
  const record = await db
    .collection("loginEmailCodes")
    .findOne({ email: "injection-signup@example.test" });
  assert.ok(
    record,
    "a non-string verificationId must not reach the query or consume any record"
  );
});

test("passwordless checkcode rejects an injected verificationId too", async () => {
  const send = await post("/api/auth/passwordless/sendcode", {
    email: "injection-passwordless@example.test",
    role: "user",
    active: true,
    localUserId: "local-user-1",
  });
  assert.equal(
    send.status,
    200,
    `sendcode failed: ${JSON.stringify(send.body)}`
  );
  const res = await post("/api/auth/passwordless/checkcode", {
    verificationId: { $ne: "" },
    verificationCode: "garbage",
    localUserId: "local-user-1",
  });
  assert.equal(res.status, 400);
  const db = await getDatabase("authentication");
  const record = await db
    .collection("loginEmailCodes")
    .findOne({ email: "injection-passwordless@example.test" });
  assert.ok(
    record,
    "a non-string verificationId must not reach the query or consume any record"
  );
});

test("server startup keeps pending verifications and creates the TTL index", async () => {
  const run = promisify(execFile);
  const { stdout } = await run(
    process.execPath,
    [path.join(__dirname, "helpers", "startdbProbe.js")],
    {
      cwd: path.join(__dirname, ".."),
      timeout: 60000,
    }
  );
  const result = JSON.parse(stdout.trim().split("\n").at(-1));
  assert.ok(
    result.survivorPresent,
    "startup must not wipe pending verification records"
  );
  assert.ok(
    result.ttlIndexFound,
    "loginEmailCodes should carry a TTL index on createdAt"
  );
  assert.equal(result.expireAfterSeconds, 300);
});

test(
  "records expire via the TTL index without a server restart",
  { skip: process.env.TTL_EXPIRY_TEST === "0" },
  async () => {
    const db = await getDatabase("authentication");
    const collection = db.collection("loginEmailCodes");
    await collection.insertOne({
      email: "ttl-expiry@example.test",
      codeId: "ttl-expiry-code-id",
      code: "irrelevant",
      body: { email: "ttl-expiry@example.test" },
      purpose: "signup",
      info: {},
      createdAt: new Date(Date.now() - 6 * 60 * 1000),
    });

    const deadline = Date.now() + 150000;
    let gone = false;
    while (Date.now() < deadline && !gone) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      gone =
        (await collection.findOne({ codeId: "ttl-expiry-code-id" })) === null;
    }
    assert.ok(
      gone,
      "a record older than expireAfterSeconds should be removed by the TTL index"
    );
  }
);

test(
  "a non-string verificationCode is rejected instead of crashing the server",
  async () => {
    const { codeId } = await signupAndCaptureCode(
      "nonstring-code@example.test",
      "nonstring-code-pw"
    );
    const res = await post("/api/auth/signup/checkcode", {
      verificationId: codeId,
      verificationCode: 123456,
      localUserId: "local-user-1",
    });
    assert.equal(res.status, 400);

    const db = await getDatabase("authentication");
    const record = await db
      .collection("loginEmailCodes")
      .findOne({ email: "nonstring-code@example.test" });
    assert.ok(
      record,
      "a non-string verificationCode must not consume the record"
    );
    const user = await db
      .collection("loginInfo")
      .findOne({ email: "nonstring-code@example.test" });
    assert.equal(user, null, "no account may be created by a malformed checkcode");

    const alive = await post("/api/auth/signup", {
      name: "Still Alive",
      email: "still-alive@example.test",
      password: "still-alive-pw",
      active: true,
      localUserId: "local-user-1",
    });
    assert.equal(
      alive.status,
      200,
      "the server must still be serving after a malformed checkcode"
    );
  }
);