#!/usr/bin/env bash
# Release builds of Kiln and the counter -> dist/electrobun.  ./build.sh [kiln|counter]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source env.sh
OUT="$NC_ROOT/dist/electrobun"; mkdir -p "$OUT"

build() { # NAME DIR
  (cd "$2" && "$NC_ROOT/scripts/heavy" "$NC_ROOT/apps/electrobun/node_modules/.bin/electrobun" build --env=stable)
  # build/ now holds the self-extracting wrapper. The archive holds what the installer unpacks.
  rm -rf "$OUT/$1"; tar -C "$OUT" --zstd -xf "$2/artifacts/stable-linux-x64-$1.tar.zst"
  mkdir -p "$OUT/download"; cp "$2"/artifacts/*"$1"* "$OUT/download/"
}
node_modules/.bin/electrobun prepare
scripts/tray-libs.sh "$OUT/lib"
if [ "${1:-kiln}" = kiln ]; then
  bun scripts/page.ts src/page.tsx src/page.css src/page.html .page Kiln --assets
  build Kiln .
fi
if [ "${1:-counter}" = counter ]; then
  bun scripts/page.ts counter/page.tsx counter/page.css src/page.html counter/.page Counter
  build Counter counter
fi
du -sh "$OUT"/*/ "$OUT"/download/*
