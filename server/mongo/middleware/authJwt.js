const jwt = require("jsonwebtoken");
const config = require("../config/auth.config.js");
const { roleRank } = require("../database.js");
const { getUser } = require("../controller/auth.controller.js");

const COOKIE_OPTIONS = {
  secure: process.env.COOKIE_SECURE !== "false",
  sameSite: "Strict",
  path: process.env.COOKIE_PATH || "/",
};

const clearSessionCookies = (res, localUserId) => {
  if (localUserId === undefined || localUserId === null || localUserId === "") {
    return;
  }
  res.clearCookie(localUserId, { ...COOKIE_OPTIONS, httpOnly: true });
  res.clearCookie(`userInfo_${localUserId}`, COOKIE_OPTIONS);
};

const removeSessionCookiesFromRequest = (req, localUserId) => {
  if (localUserId === undefined || localUserId === null || localUserId === "") {
    return;
  }
  if (req.signedCookies) {
    delete req.signedCookies[localUserId];
    delete req.signedCookies[`userInfo_${localUserId}`];
  }
  if (req.cookies) {
    delete req.cookies[localUserId];
    delete req.cookies[`userInfo_${localUserId}`];
  }
};

const verifyToken = (req, res, next) => {
  const localUserId = req.query.localUserId ?? req.body.localUserId;
  const token = req.signedCookies[localUserId];

  if (token === false) {
    clearSessionCookies(res, localUserId);
    return res.status(403).send({
      message: "Cookie tampered",
    });
  }

  if (!token) {
    clearSessionCookies(res, localUserId);
    return res.status(403).send({
      message: "No Token provided",
    });
  }

  jwt.verify(token, config.secret, (error, decoded) => {
    if (error) {
      clearSessionCookies(res, localUserId);
      return res.status(401).send({
        message: "Unauthorized",
      });
    }
    req.userId = decoded.userId.toString();
    req.userRole = decoded.userRole;
    next();
  });
};

const authorizedToCreateUser = (req, res, next) => {
  if (!req.body.role) {
    res.status(400).send({
      message: "Missing role for creating user",
    });
    return;
  }
  const targetRank = roleRank(req.body.role);
  const canCreate =
    targetRank >= 0 &&
    (req.body.role === "user" || roleRank(req.userRole) >= targetRank);
  if (!canCreate) {
    res.status(400).send({
      message: "Incorrect role for creating user",
    });
    return;
  }
  next();
};

const creatingAccountVerifyToken = (req, res, next) => {
  const localUserId = req.body.localUserId ?? req.query.localUserId;
  const token = req.signedCookies[localUserId];

  if (token === false) {
    clearSessionCookies(res, localUserId);
    removeSessionCookiesFromRequest(req, localUserId);
    return res.status(403).send({
      message: "Cookie tampered",
    });
  }

  if (!token) {
    req.userRole = null;
    req.body.role = "user";
    next();
    return;
  }

  jwt.verify(token, config.secret, (error, decoded) => {
    if (error) {
      clearSessionCookies(res, localUserId);
      removeSessionCookiesFromRequest(req, localUserId);
      req.userRole = null;
      req.body.role = "user";
      next();
      return;
    }
    req.userId = decoded.userId.toString();
    req.userRole = decoded.userRole;
    next();
  });
};

/**
 * checks if another profile already has this account signed in
 * @param {*} req
 * @param {*} res
 * @param {*} next
 */
const checkIfAlreadySignedInAndGetUser = (req, res, next) => {
  const loggedInUserIds = [];
  for (const [cookieName, token] of Object.entries(req.signedCookies)) {
    if (isNaN(cookieName)) {
      continue;
    }
    if (!token) {
      clearSessionCookies(res, cookieName);
      removeSessionCookiesFromRequest(req, cookieName);
      continue;
    }
    try {
      const decoded = jwt.verify(token, config.secret);
      loggedInUserIds.push(decoded.userId.toString());
    } catch (error) {
      clearSessionCookies(res, cookieName);
      removeSessionCookiesFromRequest(req, cookieName);
    }
  }
  getUser("email", req.body.email).then((user) => {
    req.user = user;
    if (user !== null) {
      for (const userId of loggedInUserIds) {
        if (userId === user._id.toString()) {
          return res.status(409).send({
            message: `A user is already signed in as ${user.name}`,
          });
        }
      }
    }
    next();
  });
};

const attachUserToRequest = (req, res, next) => {
  getUser("_id", req.userId)
    .then((user) => {
      req.user = user;
      if (user === null) {
        return res.status(409).send({ message: `User does not exist` });
      }
      next();
    })
    .catch((error) => {
      console.error(error);
      res.status(500).send({ message: error.message });
    });
};

const authJwt = {
  verifyToken,
  authorizedToCreateUser,
  creatingAccountVerifyToken,
  checkIfAlreadySignedInAndGetUser,
  attachUserToRequest,
};

module.exports = authJwt;
