const requireEmbedHost = () => {
  const host = process.env.EMBED_HOST;
  if (!host) {
    throw new Error("EMBED_HOST is not set");
  }
  return host;
};

module.exports = { requireEmbedHost };