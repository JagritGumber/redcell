#!/usr/bin/env bash
# Starts the release build in dist/electrobun.  KILN_DEMO=1 = no sound.  APP=counter = the one-button app.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
DIST="$ROOT/dist/electrobun"
# Electrobun links the tray library even in apps without a tray. Use the local copy when the system has none.
[ -e /usr/lib/libayatana-appindicator3.so.1 ] || export LD_LIBRARY_PATH="$DIST/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
# Electrobun puts WebKit's data under $HOME and ignores XDG_*. Keep it inside the repository.
export HOME="$ROOT/.cache/electrobun-home"; mkdir -p "$HOME"
unset XDG_DATA_HOME
if [ "${APP:-}" = counter ]; then exec "$DIST/Counter/bin/launcher" "$@"; fi
exec "$DIST/Kiln/bin/launcher" "$@"
