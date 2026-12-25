#!/usr/bin/env bash
# Production builds of Kiln and the counter -> dist/electron.  ./build.sh [kiln|counter]
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
source ../../scripts/env.sh
export electron_config_cache="$NC_ROOT/.cache/electron" XDG_CACHE_HOME="$NC_ROOT/.cache/electron-xdg"
mkdir -p "$TMPDIR"
[ -d node_modules/electron ] || bun install --ignore-scripts
"$NC_ROOT/scripts/heavy" bun build.ts "$@"
du -sh "$NC_ROOT"/dist/electron/*
