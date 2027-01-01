const { rateLimit } = require("express-rate-limit");

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const MAX_BODY_BYTES = 32 * 1024;
const MAX_MESSAGES = 100;
const MAX_TOTAL_CONTENT_CHARS = 32_000;
const MESSAGE_ROLES = new Set(["system", "user", "assistant"]);

const createRateLimiter = () =>
  rateLimit({
    windowMs: RATE_LIMIT_WINDOW_MS,
    limit: RATE_LIMIT_MAX,
    message: { message: "Too many chat requests. Try again later." },
  });

const validateChatRequest = (req, res, next) => {
  const { messages, tools, tool_choice: toolChoice } = req.body ?? {};

  const badRequest = (message) => res.status(400).send({ message });

  if (!Array.isArray(messages) || messages.length === 0) {
    return badRequest("messages must be a non-empty array");
  }
  if (messages.length > MAX_MESSAGES) {
    return badRequest(`messages exceeds the limit of ${MAX_MESSAGES}`);
  }

  let totalChars = 0;
  for (const message of messages) {
    if (
      !message ||
      typeof message !== "object" ||
      !MESSAGE_ROLES.has(message.role) ||
      typeof message.content !== "string"
    ) {
      return badRequest(
        "each message must be {role: system|user|assistant, content: string}"
      );
    }
    totalChars += message.content.length;
    if (totalChars > MAX_TOTAL_CONTENT_CHARS) {
      return badRequest(
        `messages exceed ${MAX_TOTAL_CONTENT_CHARS} characters in total`
      );
    }
  }

  if (tools !== undefined) {
    if (!Array.isArray(tools)) {
      return badRequest("tools must be an array");
    }
    const names = new Set();
    for (const declaration of tools) {
      if (
        !declaration ||
        declaration.type !== "function" ||
        !declaration.function ||
        typeof declaration.function.name !== "string" ||
        !declaration.function.name
      ) {
        return badRequest(
          "each tool must be an OpenAI function declaration with a name"
        );
      }
      if (names.has(declaration.function.name)) {
        return badRequest(
          `duplicate tool name: ${declaration.function.name}`
        );
      }
      names.add(declaration.function.name);
      if (
        declaration.function.parameters !== undefined &&
        (typeof declaration.function.parameters !== "object" ||
          declaration.function.parameters === null)
      ) {
        return badRequest("tool parameters must be a JSON schema object");
      }
    }
  }

  if (toolChoice !== undefined) {
    const isValidChoice =
      toolChoice === "auto" ||
      toolChoice === "none" ||
      toolChoice === "required" ||
      (typeof toolChoice === "object" && toolChoice !== null);
    if (!isValidChoice) {
      return badRequest(
        "tool_choice must be auto, none, required, or a function choice object"
      );
    }
  }

  next();
};

module.exports = {
  createRateLimiter,
  validateChatRequest,
  MAX_BODY_BYTES,
  RATE_LIMIT_MAX,
};
