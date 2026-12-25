#!/usr/bin/env bash
# Builds the small test tools into .cache/tools.
set -e; cd "$(dirname "$0")/.."; O=.cache/tools; mkdir -p $O; X=bench/protocols/wlr-virtual-pointer-unstable-v1.xml
wayland-scanner client-header $X $O/vp.h; wayland-scanner private-code $X $O/vp.c
cc -O2 -I$O tools/pointer.c $O/vp.c -o $O/pointer -lwayland-client
