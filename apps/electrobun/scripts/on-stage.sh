#!/usr/bin/env bash
# scripts/stage run CMD, plus the DISPLAY of the stage's own Xwayland: Electrobun forces GTK onto X11,
# and the stage clears DISPLAY. Refuses to run rather than fall back to the user's desktop.
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
PID="$(cat "$ROOT/.cache/stage/hypr.pid")" || exit 1
N="$(ss -xlpH | grep "pid=$PID," | grep -oE '/tmp/\.X11-unix/X[0-9]+ ' | grep -oE '[0-9]+ $' | tr -d ' ' | head -1)"
[ -n "$N" ] || { echo "the stage has no Xwayland" >&2; exit 1; }
exec "$ROOT/scripts/stage" run env DISPLAY=":$N" GDK_BACKEND=x11 "$@"
