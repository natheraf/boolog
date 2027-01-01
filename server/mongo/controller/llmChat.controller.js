const crypto = require("node:crypto");
const { streamText, tool, jsonSchema } = require("ai");
const { createOpenAICompatible } = require("@ai-sdk/openai-compatible");

const MODEL = "qwen3.8_27B";
const PROVIDER = "boolog";
const RESPONSE_CACHE_TTL_MS = 10 * 60_000;
const RESPONSE_CACHE_MAX_ENTRIES = 100;

const responseCache = new Map();

const cacheKeyFor = ({ messages, tools, toolChoice }) =>
  crypto
    .createHash("sha256")
    .update(
      JSON.stringify({
        model: MODEL,
        messages,
        tools: tools ?? null,
        toolChoice: toolChoice ?? null,
      })
    )
    .digest("hex");

const cacheGet = (key) => {
  const entry = responseCache.get(key);
  if (!entry) {
    return undefined;
  }
  if (entry.expiresAt <= Date.now()) {
    responseCache.delete(key);
    return undefined;
  }
  return entry;
};

const cachePut = (key, entry) => {
  responseCache.set(key, {
    ...entry,
    expiresAt: Date.now() + RESPONSE_CACHE_TTL_MS,
  });
  while (responseCache.size > RESPONSE_CACHE_MAX_ENTRIES) {
    responseCache.delete(responseCache.keys().next().value);
  }
};

const createProvider = () =>
  createOpenAICompatible({
    name: PROVIDER,
    baseURL: process.env.LLM_HOST,
    apiKey: process.env.LLM_API_KEY,
    includeUsage: true,
  });

const buildTools = (declarations) => {
  if (!declarations) {
    return undefined;
  }
  const tools = {};
  for (const declaration of declarations) {
    tools[declaration.function.name] = tool({
      description: declaration.function.description ?? "",
      inputSchema: jsonSchema(
        declaration.function.parameters ?? {
          type: "object",
          properties: {},
        }
      ),
    });
  }
  return tools;
};

const DONE_FRAME = "data: [DONE]\n\n";

exports.llmChat = async (req, res) => {
  const { messages, tools, tool_choice: toolChoice } = req.body;
  const cacheKey = cacheKeyFor({ messages, tools, toolChoice });

  let sseStarted = false;
  const writeSse = (chunk) => {
    if (res.writableEnded || res.destroyed) {
      return;
    }
    if (!sseStarted) {
      res.setHeader("Content-Type", "text/event-stream");
      res.setHeader("Cache-Control", "no-cache");
      res.setHeader("Connection", "keep-alive");
      sseStarted = true;
    }
    res.write(chunk);
  };
  const writeFrame = (frame) =>
    writeSse(`data: ${JSON.stringify(frame)}\n\n`);
  const writeDone = () => writeSse(DONE_FRAME);

  const cached = cacheGet(cacheKey);
  if (cached) {
    writeFrame({ cached: true });
    if (cached.text) {
      writeFrame({ token: cached.text });
    }
    for (const toolCall of cached.toolCalls) {
      writeFrame({ toolCall });
    }
    writeDone();
    res.end();
    return;
  }

  const abortController = new AbortController();
  res.on("close", () => {
    if (!res.writableEnded) {
      abortController.abort();
    }
  });

  const promptStart = Date.now();
  let genStart = null;
  let promptMs = 0;

  let result;
  try {
    result = streamText({
      model: createProvider()(MODEL),
      messages,
      tools: buildTools(tools),
      toolChoice: tools ? (toolChoice ?? "auto") : undefined,
      maxRetries: 0,
      temperature: 0.7,
      topP: 0.8,
      presencePenalty: 1.5,
      abortSignal: abortController.signal,
      providerOptions: {
        [PROVIDER]: {
          reasoning_effort: "none",
          chat_template_kwargs: { enable_thinking: false },
        },
      },
    });
  } catch (error) {
    console.error("llm-chat: stream setup failed", error);
    return res.status(502).send({ message: "Chat request failed" });
  }

  let text = "";
  const toolCalls = [];
  try {
    for await (const part of result.fullStream) {
      if (part.type === "error") {
        throw part.error;
      }
      if (part.type === "text-delta") {
        if (genStart === null) {
          genStart = Date.now();
          promptMs = genStart - promptStart;
        }
        text += part.text;
        writeFrame({ token: part.text });
      } else if (part.type === "tool-input-delta") {
        writeFrame({ toolCallDelta: { id: part.id, delta: part.delta } });
      } else if (part.type === "tool-call") {
        const toolCall = {
          id: part.toolCallId,
          name: part.toolName,
          arguments: part.input,
        };
        toolCalls.push(toolCall);
        writeFrame({ toolCall });
      }
    }

    if (abortController.signal.aborted) {
      res.end();
      return;
    }

    const usage = await result.usage;
    if (usage) {
      writeFrame({
        usage: {
          prompt_tokens: usage.inputTokens,
          completion_tokens: usage.outputTokens,
          genMs: genStart === null ? 0 : Date.now() - genStart,
          promptMs,
          cachedTokens: usage.inputTokenDetails?.cacheReadTokens ?? 0,
        },
      });
    }
    writeDone();
    res.end();

    cachePut(cacheKey, { text, toolCalls });
  } catch (error) {
    if (abortController.signal.aborted) {
      res.end();
      return;
    }
    console.error("llm-chat: stream failed", error);
    if (sseStarted) {
      writeFrame({ error: "Chat request failed" });
      writeDone();
      res.end();
    } else {
      res.status(502).send({ message: "Chat request failed" });
    }
  }
};
