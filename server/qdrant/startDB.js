const { getQdrantClient } = require("./database");

const QDRANT_READY_ATTEMPTS = 15;
const QDRANT_READY_DELAY_MS = 2000;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const getVectorSize = (info) => {
  const vectors = info.config.params.vectors;
  return vectors.size ?? Object.values(vectors)[0]?.size;
};

async function ensureCollectionExists(client, name, vectorSize) {
  const collections = await client.getCollections();
  const exists = collections.collections.some((c) => c.name === name);

  if (exists) {
    const existingVectorSize = getVectorSize(await client.getCollection(name));
    if (existingVectorSize === vectorSize) {
      console.log(
        `Qdrant Collection "${name}" already exists (${vectorSize}-dim).`
      );
    } else {
      console.error(
        `"${name}" holds ${existingVectorSize}-dim vectors but ${process.env.EMBED_HOST} ` +
          `now returns ${vectorSize}. Re-run with "drop" to rebuild, or point EMBED_HOST ` +
          `back at a ${existingVectorSize}-dim model.`
      );
    }
    return;
  }
  await client.createCollection(name, {
    vectors: {
      size: vectorSize,
      distance: "Cosine",
    },
  });
  console.log(`Qdrant Collection "${name}" created (${vectorSize}-dim).`);
}

async function ensurePayloadIndexes(client, name, fields) {
  for (const [field_name, field_schema] of Object.entries(fields)) {
    try {
      await client.createPayloadIndex(name, {
        field_name,
        field_schema,
        wait: true,
      });
      console.log(`Qdrant index on "${field_name}" ready.`);
    } catch (error) {
      console.error(`Failed to index "${field_name}": ${error.message}`);
    }
  }
}

async function waitForQdrant(client) {
  for (let attempt = 1; attempt <= QDRANT_READY_ATTEMPTS; attempt += 1) {
    try {
      await client.getCollections();
      return;
    } catch (error) {
      if (attempt === QDRANT_READY_ATTEMPTS) {
        throw error;
      }
      console.log(
        `Qdrant not ready (attempt ${attempt}/${QDRANT_READY_ATTEMPTS}): ${error.message}`
      );
      await sleep(QDRANT_READY_DELAY_MS);
    }
  }
}

async function getEmbeddingSize() {
  if (!process.env.EMBED_HOST) {
    throw new Error("EMBED_HOST is not set");
  }
  const res = await fetch(process.env.EMBED_HOST, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input: ["dimension probe"] }),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) {
    throw new Error(`${res.status} ${await res.text()}`);
  }
  const { data } = await res.json();
  return data[0].embedding.length;
}

module.exports = async (drop) => {
  const COLLECTION = "books";
  const client = getQdrantClient();
  const vectorSize = await getEmbeddingSize();
  await waitForQdrant(client);
  if (drop) {
    try {
      await client.deleteCollection(COLLECTION);
    } catch (error) {
      console.log(`Unable to drop "${COLLECTION}": ${error.message}`);
    }
  }
  await ensureCollectionExists(client, COLLECTION, vectorSize);
  await ensurePayloadIndexes(client, COLLECTION, {
    epubId: "keyword",
    userId: "keyword",
  });
};
