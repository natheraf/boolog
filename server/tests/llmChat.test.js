process.env.JWT_SECRET_KEY = process.env.JWT_SECRET_KEY || "llm-chat-test-secret";
process.env.COOKIE_SECURE = "false";

require("./helpers/slowBufferShim");

const { test } = require("node:test");
const assert = require("node:assert/strict");
const http = require("node:http");
const { once } = require("node:events");
const express = require("express");
const cookieParser = require("cookie-parser");
const jwt = require("jsonwebtoken");
const config = require("../mongo/config/auth.config.js");
const routes = require("../mongo/routes/resources.routes");
const {
  RATE_LIMIT_MAX,
} = require("../mongo/middleware/llmChat");

const USER_ID = "507f1f77bcf86cd799439011";
const COOKIE_PARSER_SECRET = "llm-chat-cookie-secret";
const CHAT_PATH = "/api/resources/llm-chat";

const signToken = () =>
  jwt.sign({ userId: USER_ID, userRole: "user" }, config.secret, {
    algorithm: "HS256",
    expiresIn: "7d",
  });

const chunk = (obj) => `data: ${JSON.stringify(obj)}\n\n`;
const DONE = "data: [DONE]\n\n";

const okResponseChunks = (usage) => [
  chunk({
    id: "1",
    created: 1,
    model: "m",
    choices: [{ index: 0, delta: { role: "assistant", content: "Hel" } }],
  }),
  chunk({
    id: "1",
    created: 1,
    model: "m",
    choices: [{ index: 0, delta: { content: "lo" } }],
  }),
  chunk({
    id: "1",
    created: 1,
    model: "m",
    choices: [{ index: 0, delta: {}, finish_reason: "stop" }],
  }),
  chunk({ id: "1", created: 1, model: "m", choices: [], usage }),
];

const toolResponseChunks = [
  chunk({
    id: "1",
    created: 1,
    model: "m",
    choices: [
      {
        index: 0,
        delta: {
          role: "assistant",
          tool_calls: [
            {
              index: 0,
              id: "call_1",
              function: { name: "get_weather", arguments: "" },
            },
          ],
        },
      },
    ],
  }),
  chunk({
    id: "1",
    created: 1,
    model: "m",
    choices: [
      {
        index: 0,
        delta: {
          tool_calls: [{ index: 0, function: { arguments: '{"city":"' } }],
        },
      },
    ],
  }),
  chunk({
    id: "1",
    created: 1,
    model: "m",
    choices: [
      {
        index: 0,
        delta: { tool_calls: [{ index: 0, function: { arguments: 'Paris"}' } }] },
      },
    ],
  }),
  chunk({
    id: "1",
    created: 1,
    model: "m",
    choices: [{ index: 0, delta: {}, finish_reason: "tool_calls" }],
  }),
  chunk({
    id: "1",
    created: 1,
    model: "m",
    choices: [],
    usage: { prompt_tokens: 11, completion_tokens: 5, total_tokens: 16 },
  }),
];

const modeOf = (body) => {
  const lastUser = [...(body?.messages ?? [])]
    .reverse()
    .find((message) => message.role === "user");
  const content = lastUser?.content ?? "";
  return content.startsWith("__mode:") ? content.split(":")[1].split(" ")[0] : "ok";
};

// The mock speaks the OpenAI chat-completions SSE dialect. Tests select a
// behavior by prefixing the last user message with `__mode:<name>`.
const startMockProvider = async () => {
  const state = {
    requestCount: 0,
    lastBody: null,
    closedAfterSlowStream: false,
  };
  const server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      state.requestCount += 1;
      const body = raw ? JSON.parse(raw) : null;
      state.lastBody = body;
      const mode = modeOf(body);

      if (mode === "pre-error") {
        res.writeHead(500, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "provider exploded" } }));
        return;
      }

      res.writeHead(200, {
        "Content-Type": "text/event-stream",
        "Cache-Control": "no-cache",
      });

      if (mode === "mid-error") {
        res.write(okResponseChunks({})[0]);
        setTimeout(() => res.socket.destroy(), 30);
        return;
      }

      if (mode === "slow") {
        res.write(okResponseChunks({})[0]);
        res.on("close", () => {
          state.closedAfterSlowStream = true;
        });
        setTimeout(() => {
          if (!res.writableEnded) {
            res.end(DONE);
          }
        }, 5000).unref();
        return;
      }

      if (mode === "tool") {
        for (const c of toolResponseChunks) res.write(c);
        res.end(DONE);
        return;
      }

      const usage =
        mode === "cached"
          ? {
              prompt_tokens: 10,
              completion_tokens: 2,
              total_tokens: 12,
              prompt_tokens_details: { cached_tokens: 8 },
            }
          : { prompt_tokens: 10, completion_tokens: 2, total_tokens: 12 };
      for (const c of okResponseChunks(usage)) res.write(c);
      res.end(DONE);
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    state,
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
};

const startApp = async () => {
  const app = express();
  app.set("trust proxy", 1);
  app.use(cookieParser(COOKIE_PARSER_SECRET));
  // Mirror index.js: llm-chat parses its own body with a size-capped parser.
  const unless = (paths, middleware) => (req, res, next) =>
    paths.includes(req.path) ? next() : middleware(req, res, next);
  app.use(unless([CHAT_PATH], express.json()));
  routes(app);
  app.get("/seed-session", (req, res) => {
    res.cookie(USER_ID, signToken(), { signed: true }).send("seeded");
  });
  app.get("/seed-bad-jwt", (req, res) => {
    res.cookie(USER_ID, "not-a-jwt", { signed: true }).send("seeded");
  });
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  return {
    port: server.address().port,
    close: () => new Promise((resolve) => server.close(resolve)),
  };
};

const seedCookie = async (port) => {
  const response = await fetch(`http://127.0.0.1:${port}/seed-session`);
  const pair = response.headers
    .getSetCookie()
    .map((cookie) => cookie.split(";")[0])
    .find((pair) => pair.startsWith(`${USER_ID}=`));
  assert.ok(pair, "seed route must set a signed session cookie");
  return pair;
};

const postChat = (port, { cookie, body }) =>
  fetch(`http://127.0.0.1:${port}${CHAT_PATH}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(cookie ? { Cookie: cookie } : {}),
    },
    body: JSON.stringify(body),
  });

const readSse = async (response, timeoutMs = 5000) => {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const readAll = async () => {
    const frames = [];
    let buffer = "";
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let separator;
      while ((separator = buffer.indexOf("\n\n")) !== -1) {
        const event = buffer.slice(0, separator);
        buffer = buffer.slice(separator + 2);
        for (const line of event.split("\n")) {
          if (line.startsWith("data: ")) {
            frames.push(line.slice("data: ".length));
          }
        }
      }
    }
    return frames;
  };
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error("SSE stream did not terminate")),
      timeoutMs
    );
  });
  try {
    return await Promise.race([readAll(), timeout]);
  } finally {
    clearTimeout(timer);
    reader.cancel().catch(() => {});
  }
};

const setup = async (t) => {
  const previousHost = process.env.LLM_HOST;
  const previousKey = process.env.LLM_API_KEY;
  const provider = await startMockProvider();
  process.env.LLM_HOST = provider.url;
  process.env.LLM_API_KEY = "test-key";
  const app = await startApp();
  const cookie = await seedCookie(app.port);
  t.after(async () => {
    process.env.LLM_HOST = previousHost;
    process.env.LLM_API_KEY = previousKey;
    await app.close();
    await provider.close();
  });
  return { ...app, cookie, provider };
};

const message = (text) => ({ role: "user", content: text });

test("unauthenticated chat request is rejected with 403 JSON, not a stream", async (t) => {
  const { port, provider } = await setup(t);
  const response = await postChat(port, {
    body: { localUserId: USER_ID, messages: [message("__mode:ok unauth")] },
  });
  assert.equal(response.status, 403);
  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.deepEqual(await response.json(), { message: "No Token provided" });
  assert.equal(provider.state.requestCount, 0);
});

test("invalid session token is rejected with 401", async (t) => {
  const { port } = await setup(t);
  const seed = await fetch(`http://127.0.0.1:${port}/seed-bad-jwt`);
  const cookie = seed.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .find((p) => p.startsWith(`${USER_ID}=`));
  assert.ok(cookie, "seed route must set a signed cookie");
  const response = await postChat(port, {
    cookie,
    body: { localUserId: USER_ID, messages: [message("__mode:ok badjwt")] },
  });
  assert.equal(response.status, 401);
  assert.deepEqual(await response.json(), { message: "Unauthorized" });
});

test("authenticated chat streams tokens, usage, and DONE, forwarding qwen params", async (t) => {
  const { port, cookie, provider } = await setup(t);
  const response = await postChat(port, {
    cookie,
    body: { localUserId: USER_ID, messages: [message("__mode:ok roundtrip")] },
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type"), /text\/event-stream/);

  const frames = (await readSse(response)).map((frame) =>
    frame === "[DONE]" ? "[DONE]" : JSON.parse(frame)
  );
  const tokens = frames.filter((f) => f.token).map((f) => f.token);
  assert.deepEqual(tokens, ["Hel", "lo"]);
  const usageFrame = frames.find((f) => f.usage);
  assert.ok(usageFrame, "usage frame must be present");
  assert.equal(usageFrame.usage.prompt_tokens, 10);
  assert.equal(usageFrame.usage.completion_tokens, 2);
  assert.equal(usageFrame.usage.cachedTokens, 0);
  assert.ok(usageFrame.usage.genMs >= 0);
  assert.ok(usageFrame.usage.promptMs >= 0);
  assert.equal(frames.at(-1), "[DONE]");

  const sent = provider.state.lastBody;
  assert.equal(sent.model, "qwen3.8_27B");
  assert.equal(sent.temperature, 0.7);
  assert.equal(sent.top_p, 0.8);
  assert.equal(sent.presence_penalty, 1.5);
  assert.equal(sent.reasoning_effort, "none");
  assert.deepEqual(sent.chat_template_kwargs, { enable_thinking: false });
  assert.equal(sent.stream, true);
  assert.deepEqual(sent.stream_options, { include_usage: true });
});

test("provider prompt-cache hits are reported in the usage frame", async (t) => {
  const { port, cookie } = await setup(t);
  const response = await postChat(port, {
    cookie,
    body: { localUserId: USER_ID, messages: [message("__mode:cached cachehit")] },
  });
  const frames = (await readSse(response)).map((frame) =>
    frame === "[DONE]" ? "[DONE]" : JSON.parse(frame)
  );
  const usageFrame = frames.find((f) => f.usage);
  assert.ok(usageFrame);
  assert.equal(usageFrame.usage.cachedTokens, 8);
});

test("mid-stream provider failure terminates the response instead of hanging", async (t) => {
  const { port, cookie } = await setup(t);
  const response = await postChat(port, {
    cookie,
    body: { localUserId: USER_ID, messages: [message("__mode:mid-error streambreak")] },
  });
  assert.equal(response.status, 200);
  const frames = (await readSse(response, 8000)).map((frame) =>
    frame === "[DONE]" ? "[DONE]" : JSON.parse(frame)
  );
  assert.ok(
    frames.some((f) => f.token === "Hel"),
    "tokens streamed before the failure must arrive"
  );
  assert.ok(
    frames.some((f) => f.error),
    "an error frame must mark the failed stream"
  );
  assert.equal(frames.at(-1), "[DONE]");
});

test("provider failure before streaming returns a 502 JSON error", async (t) => {
  const { port, cookie, provider } = await setup(t);
  const response = await postChat(port, {
    cookie,
    body: { localUserId: USER_ID, messages: [message("__mode:pre-error boom")] },
  });
  assert.equal(response.status, 502);
  assert.match(response.headers.get("content-type"), /application\/json/);
  assert.deepEqual(await response.json(), { message: "Chat request failed" });
  assert.equal(provider.state.requestCount, 1);
});

test("request bodies over the size cap are rejected with 413", async (t) => {
  const { port, cookie } = await setup(t);
  const response = await postChat(port, {
    cookie,
    body: {
      localUserId: USER_ID,
      messages: [message("x".repeat(40_000))],
    },
  });
  assert.equal(response.status, 413);
});

test("malformed chat requests are rejected with 400", async (t) => {
  const { port, cookie, provider } = await setup(t);
  const post = (body) =>
    postChat(port, { cookie, body: { localUserId: USER_ID, ...body } });

  const missingMessages = await post({});
  assert.equal(missingMessages.status, 400);

  const badRole = await post({ messages: [{ role: "tool", content: "x" }] });
  assert.equal(badRole.status, 400);

  const nonStringContent = await post({
    messages: [{ role: "user", content: { nested: true } }],
  });
  assert.equal(nonStringContent.status, 400);

  const tooManyMessages = await post({
    messages: Array.from({ length: 101 }, () => message("x")),
  });
  assert.equal(tooManyMessages.status, 400);

  const tooManyChars = await post({
    messages: [message("x".repeat(16_200)), message("y".repeat(16_200))],
  });
  assert.equal(tooManyChars.status, 400);

  const badTool = await post({
    messages: [message("x")],
    tools: [{ type: "function", function: {} }],
  });
  assert.equal(badTool.status, 400);

  assert.equal(provider.state.requestCount, 0);
});

test("rate limiter answers 429 once the per-minute budget is exhausted", async (t) => {
  const { port, provider } = await setup(t);
  const statuses = [];
  for (let i = 0; i < RATE_LIMIT_MAX + 2; i += 1) {
    const response = await postChat(port, {
      body: { localUserId: USER_ID, messages: [message(`__mode:ok rl${i}`)] },
    });
    statuses.push(response.status);
    if (response.status === 429) {
      assert.match(response.headers.get("retry-after") ?? "", /^\d+$/);
      assert.deepEqual(await response.json(), {
        message: "Too many chat requests. Try again later.",
      });
    }
  }
  assert.deepEqual(
    statuses,
    [
      ...Array(RATE_LIMIT_MAX).fill(403),
      ...Array(2).fill(429),
    ],
    "unauthenticated requests consume the limiter budget, then get 429"
  );
  assert.equal(provider.state.requestCount, 0);
});

test("tool declarations are forwarded and tool calls streamed back as frames", async (t) => {
  const { port, cookie, provider } = await setup(t);
  const response = await postChat(port, {
    cookie,
    body: {
      localUserId: USER_ID,
      messages: [message("__mode:tool toolday")],
      tools: [
        {
          type: "function",
          function: {
            name: "get_weather",
            description: "Get the weather for a city",
            parameters: {
              type: "object",
              properties: { city: { type: "string" } },
              required: ["city"],
            },
          },
        },
      ],
      tool_choice: "auto",
    },
  });
  assert.equal(response.status, 200);
  const frames = (await readSse(response)).map((frame) =>
    frame === "[DONE]" ? "[DONE]" : JSON.parse(frame)
  );
  const toolCall = frames.find((f) => f.toolCall);
  assert.ok(toolCall, "a completed tool call frame must be present");
  assert.equal(toolCall.toolCall.id, "call_1");
  assert.equal(toolCall.toolCall.name, "get_weather");
  assert.deepEqual(toolCall.toolCall.arguments, { city: "Paris" });
  assert.ok(
    frames.some((f) => f.toolCallDelta),
    "tool argument deltas must be streamed"
  );
  assert.equal(frames.at(-1), "[DONE]");

  const sent = provider.state.lastBody;
  assert.equal(sent.tools[0].function.name, "get_weather");
  assert.equal(sent.tool_choice, "auto");
});

test("identical requests are served from the response cache without touching the provider", async (t) => {
  const { port, cookie, provider } = await setup(t);
  const body = {
    localUserId: USER_ID,
    messages: [message("__mode:ok cacheable")],
  };

  const first = await readSse(
    await postChat(port, { cookie, body })
  );
  const second = await readSse(
    await postChat(port, { cookie, body })
  );

  assert.equal(provider.state.requestCount, 1);
  const secondFrames = second.map((frame) =>
    frame === "[DONE]" ? "[DONE]" : JSON.parse(frame)
  );
  assert.deepEqual(secondFrames[0], { cached: true });
  const cachedText = secondFrames
    .filter((f) => f.token)
    .map((f) => f.token)
    .join("");
  assert.equal(cachedText, "Hello");
  assert.equal(secondFrames.at(-1), "[DONE]");
  assert.ok(
    first.filter((f) => f !== "[DONE]").length > 1,
    "the first request must stream from the provider"
  );
});

test("client disconnect aborts the upstream provider request", async (t) => {
  const { port, cookie, provider } = await setup(t);
  const controller = new AbortController();
  const response = await fetch(`http://127.0.0.1:${port}${CHAT_PATH}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: cookie,
    },
    body: JSON.stringify({
      localUserId: USER_ID,
      messages: [message("__mode:slow disconnect")],
    }),
    signal: controller.signal,
  });
  assert.equal(response.status, 200);
  const reader = response.body.getReader();
  const { value } = await reader.read();
  assert.ok(value, "first chunk must arrive before aborting");
  controller.abort();
  await reader.cancel().catch(() => {});

  const deadline = Date.now() + 3000;
  while (!provider.state.closedAfterSlowStream && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  assert.ok(
    provider.state.closedAfterSlowStream,
    "aborting the client must close the upstream provider connection"
  );
});
