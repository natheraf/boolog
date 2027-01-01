// Node 24+ removed buffer.SlowBuffer; buffer-equal-constant-time@1.0.1 (via
// jwa/jsonwebtoken) reads SlowBuffer.prototype at require time and crashes.
// Alias it so JWT-dependent test files load on newer Node runtimes.
const buffer = require("node:buffer");

if (buffer.SlowBuffer === undefined) {
  buffer.SlowBuffer = globalThis.Buffer;
}
