# Benchmark plan (input for the benchmark agent)

All runs on the private stage, same machine state, at least 5 runs each, medians, raw runs kept.

1. **The race:** Kiln in nochrome, Electrobun, Electron. PSS over the whole process tree (JavaScript
   runtime included, mpv excluded unless playing) idle after 30 s; cold start to first visible frame;
   shipped size.
2. **What React costs:** a one-button counter three ways: pure Blood (no React, no Bun), React over
   the bridge, and the same in Electrobun and Electron if cheap. Press to updated window, memory,
   cold start, size, all with the same method.
   Split the bridge round trip: host to Bun, React work, Bun to host, layout and draw.
   CLOCK_MONOTONIC is shared by both processes (Bun: `Bun.nanoseconds()` is not; read the real clock).
3. **CPU:** Kiln paused and playing, per process, over 20 s. Blood issue 2727: on Linux a pending
   `Cmds.after` timer keeps presenting frames at display rate. Prove the progress bar does not
   trigger it: count presented frames per second while playing and while paused.
4. **Host-local work:** hover, scrolling, style springs and typed-text echo never wait on JavaScript.
   Prove it: stop the Bun process with SIGSTOP and check that hover, scroll and typing still draw.
