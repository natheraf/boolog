const ROLES = ["super_admin", "admin", "user"];

let connectionPromise = null;

const connect = () => {
  if (!connectionPromise) {
    const { MongoClient } = require("mongodb");
    const url = process.env.MONGODB_URI || "mongodb://localhost:27017";
    const client = new MongoClient(url);
    connectionPromise = client
      .connect()
      .then(() => client)
      .catch((error) => {
        connectionPromise = null;
        client.close().catch(() => {});
        throw error;
      });
  }
  return connectionPromise;
};

const getDatabase = (dbName) =>
  connect().then((client) => client.db(dbName));

module.exports = { getDatabase, ROLES };
