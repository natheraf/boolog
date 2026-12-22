const { randomUUID } = require("node:crypto");
const { EPub } = require("epub2");
const { RecursiveCharacterTextSplitter } = require("@langchain/textsplitters");

const parseEpub = async (file) => {
  const epub = await EPub.createAsync(file.buffer ?? file);
  const chapters = [];
  for (const [index, chapter] of epub.flow.entries()) {
    const text = await epub.getChapterAsync(chapter.id);
    const clean = text
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (clean.length <= 50) continue;
    chapters.push({ index, title: chapter.title || "", text: clean });
  }
  return chapters;
};

async function chunkChapters(chapters) {
  const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 2000, // characters per chunk (~500 tokens)
    chunkOverlap: 200, // characters of overlap between chunks
  });
  const chunks = [];
  for (const chapter of chapters) {
    const docs = await splitter.createDocuments([chapter.text]);
    for (const chunk of docs) {
      chunks.push({
        text: chunk.pageContent,
        chapterIndex: chapter.index,
        title: chapter.title,
      });
    }
  }
  return chunks;
}

const EMBED_BATCH_SIZE = 16;

const toEmbeddable = (chunk) =>
  `title: ${chunk.title || "none"} | text: ${chunk.text}`;

async function embedBatch(input) {
  if (!process.env.EMBED_HOST) {
    throw new Error("EMBED_HOST is not set");
  }
  const res = await fetch(process.env.EMBED_HOST, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ input }),
    signal: AbortSignal.timeout(120_000),
  });
  if (!res.ok) {
    throw new Error(`Embedding failed: ${res.status} ${await res.text()}`);
  }
  const { data } = await res.json();
  const vectors = data
    .sort((a, b) => a.index - b.index)
    .map((d) => d.embedding);

  if (vectors.length !== input.length) {
    throw new Error(
      `Embedding count mismatch: sent ${input.length} inputs, received ${vectors.length}`
    );
  }
  return vectors;
}

async function embedChunks(chunks) {
  const embeddings = [];
  for (let i = 0; i < chunks.length; i += EMBED_BATCH_SIZE) {
    const batch = chunks.slice(i, i + EMBED_BATCH_SIZE);
    embeddings.push(...(await embedBatch(batch.map(toEmbeddable))));
  }
  return embeddings;
}

const parseChunkEmbedEpub = async (req, res, next) => {
  if (!req.file) {
    return res.status(400).send({ message: "Files missing from request" });
  }
  let chunks;
  try {
    const chapters = await parseEpub(req.file);
    chunks = await chunkChapters(chapters);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
  req.chunks = chunks;
  try {
    req.embeddings = await embedChunks(chunks);
  } catch (e) {
    return res.status(502).json({ error: e.message });
  }
  next();
};

const upsertToQdrant = async (req, res) => {
  if (!req.embeddings) {
    return res
      .status(400)
      .send({ message: "Embeddings missing when upsert to Qdrant" });
  }
  const { epubId, userId, client, chunks, embeddings } = req;
  try {
    await client.delete("books", {
      filter: {
        must: [
          { key: "userId", match: { value: userId } },
          { key: "epubId", match: { value: epubId } },
        ],
      },
    });
    await client.upsert("books", {
      points: chunks.map((chunk, index) => ({
        id: randomUUID(),
        vector: embeddings[index],
        payload: {
          epubId,
          userId,
          chunkIndex: index,
          text: chunk.text,
          chapterIndex: chunk.chapterIndex,
          chapterTitle: chunk.title,
        },
      })),
    });
    res.sendStatus(200);
  } catch (error) {
    console.error(error);
    res.status(500).send({ message: error.message });
  }
};

module.exports = {
  parseChunkEmbedEpub,
  upsertToQdrant,
};
