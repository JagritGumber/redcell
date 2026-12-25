#!/usr/bin/env bash
# Builds what the benchmark needs besides the apps.  bench/build.sh [tools|counters]   default: both
#   tools     the capture client and the cache helper -> .cache/bench/bin
#   counters  the one-button app twice, with the flags of scripts/build:
#             React in Bun -> dist/nochrome-counter, native/counter -> dist/nochrome-counter-blood
# Run scripts/build first: the React counter uses the host of dist/kiln. The web versions have their
# own build.sh in apps/electrobun and apps/electron. `bun bench/run.ts build` runs all of them.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."; source scripts/env.sh
B=.cache/bench; mkdir -p $B/bin $B/gen
what="${1:-all}"
if [ $what = all ] || [ $what = tools ]; then
  for p in "vp bench/protocols/wlr-virtual-pointer-unstable-v1.xml" "sc bench/protocols/wlr-screencopy-unstable-v1.xml"; do set -- $p
    wayland-scanner client-header "$2" $B/gen/$1.h; wayland-scanner private-code "$2" $B/gen/$1.c; done
  cc -O2 -Wall -Wextra -I$B/gen bench/firstframe.c $B/gen/vp.c $B/gen/sc.c -o $B/bin/firstframe -lwayland-client
  cc -O2 -Wall -Wextra bench/evict.c -o $B/bin/evict
fi
if [ $what = all ] || [ $what = counters ]; then
  [ -x dist/kiln/host ] || { echo "run scripts/build first" >&2; exit 1; }
  D=dist/nochrome-counter; rm -rf $D; mkdir -p $D
  cp dist/kiln/host $D/host; cp -r dist/kiln/lib $D/lib
  # `timed` is a second program with a clock in it, so the counter that is measured carries none.
  for n in native timed; do
    NODE_ENV=production scripts/heavy bun build bench/counter/$n.tsx --compile --minify --bytecode --format=esm \
      --define 'process.env.NODE_ENV="production"' --compile-exec-argv="--smol" \
      --no-compile-autoload-dotenv --no-compile-autoload-bunfig --outfile $D/$n >/dev/null
  done
  mv $D/native $D/counter; mv $D/timed $B/bin/timed
  D=dist/nochrome-counter-blood; rm -rf $D; mkdir -p $D
  (cd native && ../scripts/heavy blood build counter.main --release -o ../$D/counter)
  strip $D/counter; cp -r dist/kiln/lib $D/lib
  # Every other app starts through a small shell script, so these do too.
  for D in dist/nochrome-counter dist/nochrome-counter-blood; do
    printf '%s\n' '#!/usr/bin/env bash' 'set -e; D="$(cd "$(dirname "$0")" && pwd)"' 'exec "$D/counter" "$@"' >$D/run.sh; chmod +x $D/run.sh
  done
fi
