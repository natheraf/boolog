const { getClient } = require("../middleware");
const { parseChunkEmbedEpub, upsertToQdrant } = require("../middleware/epub");
const multer = require("multer");
const storage = multer.memoryStorage();
const upload = multer({
  storage: storage,
  limits: { fileSize: Math.pow(2, 30) }, // 1 GB,
});
const { authJwt } = require("../../mongo/middleware");

module.exports = function (app) {
  app.post(
    "/api/qdrant/embed/epub",
    [
      upload.single("file"),
      authJwt.verifyToken,
      getClient,
      parseChunkEmbedEpub,
    ],
    upsertToQdrant
  );
};
