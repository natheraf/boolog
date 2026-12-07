const { getQdrantClient } = require("../database");

const getClient = (req, res, next) => {
  req.client = getQdrantClient();
  next();
};

module.exports = {
  getClient,
};
