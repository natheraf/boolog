// Runs startDB(false) in its own process (startDB opens its own MongoClient)
// and reports whether a pending verification record survives and whether the
// TTL index on createdAt was created.
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

(async () => {
  const { MongoClient } = require("mongodb");
  const client = new MongoClient(process.env.MONGODB_URI || "mongodb://localhost:27017");
  await client.connect();
  const collection = client.db("authentication").collection("loginEmailCodes");

  await collection.deleteMany({});
  await collection.insertOne({
    email: "startup-survivor@example.test",
    codeId: "startup-survivor-code-id",
    code: "irrelevant",
    body: { email: "startup-survivor@example.test" },
    purpose: "signup",
    info: {},
    createdAt: new Date(),
  });

  require("../../mongo/startDB")(false);

  let ttlIndex = null;
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    await delay(250);
    const indexes = await collection.indexes().toArray();
    ttlIndex = indexes.find((index) => index.key && index.key.createdAt === 1) ?? null;
    if (ttlIndex) break;
  }

  // On the unfixed startup path the collection is dropped right after
  // createMissingCollections resolves; give that drop time to land before
  // judging whether the record survived.
  await delay(1500);
  const survivor = await collection.findOne({
    codeId: "startup-survivor-code-id",
  });

  console.log(
    JSON.stringify({
      ttlIndexFound: Boolean(ttlIndex),
      expireAfterSeconds: ttlIndex?.expireAfterSeconds ?? null,
      survivorPresent: Boolean(survivor),
    })
  );
  process.exit(0);
})().catch((error) => {
  console.error(error);
  process.exit(1);
});