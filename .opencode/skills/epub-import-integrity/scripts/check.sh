#!/bin/sh
set -eu
DIR=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
ROOT=$(CDPATH= cd -- "$DIR/../../../.." && pwd)
NODE="${BOOLOG_FV_NODE:-}"
if [ -z "$NODE" ]; then
  if [ -x /opt/node22/bin/node ]; then NODE=/opt/node22/bin/node; else NODE=$(command -v node || true); fi
fi
if [ -z "$NODE" ]; then
  echo "ERROR: Node.js not found; set BOOLOG_FV_NODE" >&2
  exit 1
fi
NPM="$(dirname "$NODE")/npm"
[ -x "$NPM" ] || NPM=$(command -v npm || true)
install_deps() {
  if [ -z "$NPM" ]; then
    echo "ERROR: npm not found; set PATH or install dependencies under $1" >&2
    exit 1
  fi
  (cd "$1" && PATH="$(dirname "$NODE"):$PATH" "$NPM" install --no-audit --no-fund >/dev/null 2>&1)
}
if [ ! -d "$DIR/node_modules/playwright-core" ]; then
  install_deps "$DIR"
fi
if [ ! -d "$ROOT/rclient/node_modules/fast-xml-parser" ]; then
  install_deps "$ROOT/rclient"
fi
exec "$NODE" "$DIR/check.mjs" "$@"
