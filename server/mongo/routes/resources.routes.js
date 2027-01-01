const express = require("express");
const { authJwt } = require("../middleware");
const controller = require("../controller/resources.controller");
const llmChatController = require("../controller/llmChat.controller");
const llmChatMiddleware = require("../middleware/llmChat");

module.exports = function (app) {
  app.get("/api/resources/get", [], controller.get);
  app.post(
    "/api/resources/llm-chat",
    [
      llmChatMiddleware.createRateLimiter(),
      express.json({ limit: llmChatMiddleware.MAX_BODY_BYTES }),
      authJwt.verifyToken,
      llmChatMiddleware.validateChatRequest,
    ],
    llmChatController.llmChat
  );
};
