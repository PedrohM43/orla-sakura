#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
npm ci --no-fund
npm run check
npm test
cargo test --locked --release
if [ "${1:-}" = "--portable" ]; then
    npm run build
    node scripts/package.mjs
elif [ "${1:-}" = "--system" ]; then
    npm run build
    node scripts/package.mjs --system
elif [ "${1:-}" = "--runtime" ]; then
    npm run build
    node scripts/package.mjs --runtime "$2"
else
    python3 scripts/chromium.py "$@"
fi
