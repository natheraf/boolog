const { QdrantClient } = require("@qdrant/js-client-rest");

let client;
const getQdrantClient = () => {
  client ??= new QdrantClient({
    host: process.env.QDRANT_HOST,
    port: process.env.QDRANT_PORT,
    timeout: 10000,
  });
  return client;
};

module.exports = { getQdrantClient };
