// The app's URL path prefix, derived from COOKIE_PATH: it carries a trailing
// slash when set ("/" at the root, "/<N>/" for per-PR previews); unset means "/".
const appPathPrefix = () => process.env.COOKIE_PATH || "/";

module.exports = { appPathPrefix };