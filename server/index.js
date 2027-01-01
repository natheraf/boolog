const express = require("express");
const app = express();
const path = require("path");
require("dotenv").config();
const cors = require("cors");
const cookieParser = require("cookie-parser");

app.set("trust proxy", 1);

const corsOptions = {
  origin: process.env.CLIENT_ORIGIN || "http://localhost:3000",
  exposedHeaders: ["Content-Disposition"],
  credentials: true,
};
app.use(cookieParser(process.env.COOKIE_PARSER_SECRET));
app.use(cors(corsOptions));

// disable preprocessing requests unless
const unlessPaths = [
  "/api/drive/put/one/stream",
  "/api/resources/llm-chat",
];
const unless = (paths, middleware) => (req, res, next) => {
  if (paths.includes(req.path)) {
    return next();
  }
  return middleware(req, res, next);
};
app.use(unless(unlessPaths, express.json()));
app.use(unless(unlessPaths, express.urlencoded({ extended: true })));

/**
 * Connecting to database. The `drop` argument drops and resync all tables.
 */
require("./mongo/startDB")(process.argv.includes("drop"));
require("./qdrant/startDB")(process.argv.includes("drop")).catch((error) =>
  console.log(`Unable to initialize Qdrant: ${error.message}`)
);

app.use(function (req, res, next) {
  res.header(
    "Access-Control-Allow-Headers",
    "x-access-token, Origin, Content-Type, Accept"
  );
  next();
});

/**
 * Define all our routes into express app.
 */
require("./mongo/routes/google.routes")(app);
require("./mongo/routes/auth.routes")(app);
require("./mongo/routes/lists.routes")(app);
require("./mongo/routes/generic.routes")(app);
require("./mongo/routes/resources.routes")(app);
require("./qdrant/routes/epub.routes")(app);
app.use("/jsdoc-front", express.static(path.join(__dirname, "../rclient/jsdoc/out")));
app.use("/jsdoc-back", express.static(path.join(__dirname, "../server/jsdoc/out")));
app.use(express.static(path.join(__dirname, "../rclient/build")));

const port = process.env.PORT || 8080;

/**
 * If `dev` was in our arguments, we will start the app by listening for HTTP requests. This is
used for development.
 *
 * Otherwise we will start our app in production mode with SSL certificates.
 */
if (process.argv.includes("dev")) {
  app.listen(port, () => console.log(`Express Server on port ${port}`));
} else {
  app.get("*", (req, res) => {
    if (req.path.startsWith("/api")) {
      return res.status(404).json({ message: "Not Found" });
    }
    res.sendFile(path.join(__dirname, "../rclient/build/index.html"), (err) => {
      if (err) res.status(404).end();
    });
  });
  app.listen(port, () => console.log(`Express Server on port ${port}`));
}
