#!/usr/bin/env bash
# Starts the packed build in dist/electron.  KILN_DEMO=1 = no sound.  APP=counter = the one-button app.
# Chromium's sandbox stays on. It needs unprivileged user namespaces, which this kernel allows; the
# setuid helper chrome-sandbox is only for systems that do not. Never add --no-sandbox here.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# Chromium's per-app data stays inside the repository.
export XDG_CONFIG_HOME="$ROOT/.cache/electron-data"
N=Kiln; [ "${APP:-}" = counter ] && N=Counter
exec "$ROOT/dist/electron/$N-linux-x64/$N" "$@"
