# Benchmarks

The same React source and the same Tailwind classes, three ways: nochrome, Electrobun 2.0.8 (which uses the
system's WebKitGTK) and Electron 45.8.2. Then one button four ways, to see what React costs next to plain Blood.

## In short

Kiln in nochrome against the better of the two web versions each time, medians of five runs:

- **Memory:** 84 MB against 296 MB, Bun and its JavaScript engine included.
- **Start to first frame:** 149 ms against 485 ms, or 358 ms against 956 ms with the app's files not cached.
- **Size:** 115 MB against 167 MB, and Electrobun also needs WebKitGTK from the system. 81 MB of ours is Bun.
- **Click to pixels:** 28 ms against 32 ms in the median. Too close to call a win.

Where nochrome loses:

- **Slow clicks:** at the 90th percentile Kiln takes 46 ms, Electron 41 ms.
- **Paused:** 0.44% of a core, Electron 0.08%.
- **GPU memory for one button:** 43 MB allocated, both web versions 33 to 36 MB.

What React costs, next to the same button in plain Blood: about 33 MB of memory, 86 MB on disk, and 9 ms at start
(76 ms with files not cached). In a click it costs almost nothing you can see: 12.8 ms against 12.4 ms. React's part of the
trip is 0.9 ms and the pipe takes 0.3 ms both ways.

While a song plays the window redraws about four times a second, for the progress bar, and not at all when paused. So
the pending timer that keeps some Blood windows drawing (issue 2727) is not hit here. The album page and the queue
also have small moving bars, which redraw at 60 frames a second. An early single run on a busy machine, not part of the tables,
gave 14% of a core for that in nochrome, 37% in Electron and 119% in Electrobun.

<!-- tables: bun bench/report.ts -->

## Kiln, the same React app three ways

| Median | Electrobun | Electron | nochrome |
| --- | ---: | ---: | ---: |
| Memory, whole process tree (PSS) | 306.9 MB | 296.0 MB | 83.6 MB |
| Processes | 4 | 7 | 2 |
| GPU memory allocated | 173.8 MB | 84.8 MB | 73.9 MB |
| Start to first visible frame, just used | 602 ms | 485 ms | 149 ms |
| Start to first visible frame, app files not cached | 1296 ms | 956 ms | 358 ms |
| Mouse release to changed pixels | 45.9 ms | 31.5 ms | 28.5 ms |
| Mouse release to changed pixels, p90 | 65.2 ms | 40.6 ms | 46.1 ms |
| Size on disk | 166.7 MB | 310.0 MB | 114.5 MB |
| Size on disk without music and covers | 145.0 MB | 290.8 MB | 92.9 MB |
| Packed (tar, zstd -19) | 70.5 MB | 119.5 MB | 54.8 MB |

Every run:

| App | Run | PSS MB | GPU MB | Just used ms | Not cached ms | Release to pixels ms | Busy before | Noisy |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Electrobun | 1 | 306.9 | 174.3 | 602 | 903 | 47.1 | 12% |  |
| Electrobun | 2 | 304.7 | 173.5 | 639 | 1391 | 38.5 | 11% |  |
| Electrobun | 3 | 313.9 | 173.8 | 679 | 949 | 50.0 | 10% |  |
| Electrobun | 4 | 272.5 | 174.2 | 542 | 1698 | 49.5 | 4% |  |
| Electrobun | 5 | 307.9 | 173.8 | 531 | 1296 | 45.7 | 4% |  |
| Electron | 1 | 296.0 | 84.2 | 389 | 947 | 27.8 | 10% |  |
| Electron | 2 | 300.5 | 84.5 | 538 | 1546 | 29.8 | 11% |  |
| Electron | 3 | 302.4 | 85.0 | 426 | 1575 | 32.9 | 7% |  |
| Electron | 4 | 267.6 | 84.8 | 677 | 956 | 33.1 | 4% |  |
| Electron | 5 | 266.7 | 85.0 | 485 | 913 | 33.4 | 4% |  |
| nochrome | 1 | 89.4 | 74.0 | 144 | 344 | 35.7 | 11% |  |
| nochrome | 2 | 78.0 | 71.9 | 149 | 324 | 27.7 | 20% | yes |
| nochrome | 3 | 87.4 | 73.9 | 124 | 358 | 28.5 | 19% | yes |
| nochrome | 4 | 80.2 | 74.0 | 195 | 488 | 27.1 | 4% |  |
| nochrome | 5 | 83.6 | 72.0 | 195 | 383 | 29.7 | 6% |  |

### Where the memory is (run 3)

| App | Process | PSS MB | of it private MB |
| --- | ---: | ---: | ---: |
| Electrobun | launcher | 0.6 | 0.6 |
| Electrobun | bun | 118.1 | 80.7 |
| Electrobun | WebKitNetworkProcess | 22.0 | 11.5 |
| Electrobun | WebKitWebProcess | 173.1 | 137.1 |
| Electron | Kiln | 100.5 | 58.2 |
| Electron | Kiln zygote | 15.2 | 0.9 |
| Electron | Kiln zygote | 13.3 | 0.3 |
| Electron | Kiln zygote | 4.5 | 0.2 |
| Electron | Kiln gpu-process | 75.9 | 44.6 |
| Electron | Kiln utility network | 27.3 | 12.8 |
| Electron | Kiln renderer | 65.7 | 42.1 |
| nochrome | kiln | 44.4 | 44.4 |
| nochrome | host | 43.0 | 40.6 |

## What React costs: one button

| Median | Blood alone | Electrobun | Electron | nochrome |
| --- | ---: | ---: | ---: | ---: |
| Memory, whole process tree (PSS) | 29.4 MB | 248.1 MB | 275.4 MB | 62.3 MB |
| Processes | 1 | 4 | 7 | 2 |
| GPU memory allocated | 46.9 MB | 36.3 MB | 33.3 MB | 42.9 MB |
| Start to first visible frame, just used | 93 ms | 382 ms | 277 ms | 102 ms |
| Start to first visible frame, app files not cached | 109 ms | 691 ms | 715 ms | 185 ms |
| Mouse release to changed pixels | 12.4 ms | 25.7 ms | 29.8 ms | 12.8 ms |
| Mouse release to changed pixels, p90 | 18.8 ms | 36.7 ms | 36.3 ms | 21.8 ms |
| Size on disk | 6.1 MB | 144.7 MB | 288.0 MB | 92.0 MB |
| Size on disk without music and covers | 6.1 MB | 144.7 MB | 288.0 MB | 92.0 MB |
| Packed (tar, zstd -19) | 2.1 MB | 48.8 MB | 97.8 MB | 32.9 MB |

Every run:

| App | Run | PSS MB | GPU MB | Just used ms | Not cached ms | Release to pixels ms | Busy before | Noisy |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Blood alone | 1 | 30.8 | 46.9 | 96 | 106 | 12.5 | 11% |  |
| Blood alone | 2 | 21.9 | 46.9 | 108 | 93 | 11.7 | 7% |  |
| Blood alone | 3 | 26.3 | 46.8 | 91 | 117 | 13.5 | 23% | yes |
| Blood alone | 4 | 30.4 | 46.8 | 93 | 121 | 12.3 | 4% |  |
| Blood alone | 5 | 29.4 | 46.9 | 85 | 109 | 11.1 | 3% |  |
| Electrobun | 1 | 248.1 | 36.2 | 341 | 847 | 22.0 | 21% | yes |
| Electrobun | 2 | 166.4 | 36.2 | 382 | 691 | 23.2 | 4% |  |
| Electrobun | 3 | 256.1 | 36.3 | 550 | 646 | 27.4 | 11% |  |
| Electrobun | 4 | 249.7 | 36.4 | 375 | 751 | 25.2 | 2% |  |
| Electrobun | 5 | 246.7 | 36.4 | 442 | 557 | 30.5 | 3% |  |
| Electron | 1 | 241.0 | 33.3 | 320 | 715 | 30.5 | 19% | yes |
| Electron | 2 | 275.7 | 33.0 | 277 | 706 | 27.2 | 20% | yes |
| Electron | 3 | 280.0 | 33.2 | 244 | 803 | 28.6 | 4% |  |
| Electron | 4 | 275.4 | 33.3 | 267 | 676 | 29.6 | 9% |  |
| Electron | 5 | 275.0 | 33.3 | 278 | 756 | 32.4 | 2% |  |
| nochrome | 1 | 57.7 | 42.8 | 119 | 177 | 11.1 | 13% |  |
| nochrome | 2 | 66.5 | 42.9 | 102 | 192 | 13.0 | 3% |  |
| nochrome | 3 | 59.9 | 42.8 | 91 | 185 | 12.3 | 14% |  |
| nochrome | 4 | 62.4 | 42.9 | 90 | 171 | 11.1 | 9% |  |
| nochrome | 5 | 62.3 | 42.9 | 131 | 200 | 18.0 | 4% |  |

### A click across the bridge

120 clicks.

| Step | Median ms | p90 ms |
| --- | ---: | ---: |
| Input to host | 0.59 | 0.94 |
| Host to Bun | 0.22 | 0.31 |
| React in Bun, to the commit written | 0.91 | 1.46 |
| Bun to host | 0.07 | 0.12 |
| Host: read, layout, draw, hand to the GPU | 1.37 | 1.70 |
| To visible pixels (vsync, compositor, capture) | 10.81 | 18.01 |
| **Event out to frame handed over** | 2.66 | 3.47 |

## CPU while playing and paused

| App | Playing, library | frames/s | Playing, Liked screen | frames/s | Paused | frames/s |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Electrobun | 9.35% | 3.8 | 5.82% | 3.8 | 0.92% | 0.0 |
| Electron | 4.81% | 3.8 | 4.38% | 3.8 | 0.08% | 0.0 |
| nochrome | 3.46% | 3.8 | 2.63% | 3.8 | 0.44% | 0.0 |

Percent of one core, all processes, without mpv. Medians of 5 runs.

## What works while JavaScript stands still

| With the Bun process stopped (SIGSTOP) | Pixels changed | Expected |  |
| --- | ---: | ---: | ---: |
| hover over a sleeve | 5003 | changes | ok |
| click on Liked (needs React) | 0 | stays | ok |
| focus the search field | 12641 | changes | ok |
| type vesper | 945 | changes | ok |
| wheel over the shelf | 505737 | changes | ok |
| wheel back | 505737 | changes | ok |
| let JavaScript run again | 432179 | changes | ok |

## Conditions

Session 20261225T103043, commit 3b694be (from before this repository was published), 13th Gen Intel(R) Core(TM) i5-13420H, Linux 7.3.4-1-cachyos, governor `powersave`, on mains.

No failed runs.

<!-- end of tables -->

## Method

- **Machine.** One laptop, on mains or battery as noted, also used by a person. A run starts only below 15% CPU use,
  load 4 and with 2.5 GB free. After a minute of waiting it runs anyway and is marked as noisy.
- **Stage.** A private invisible desktop: Hyprland inside KWin's virtual output, 1600x1000 at 60 Hz, on the real GPU. nochrome and
  Electron are Wayland windows. Electrobun forces X11, so it goes through Xwayland.
- **Same wrapper for all.** Every app is a release build in its own systemd scope with a 3 GB memory cap. Runs alternate A B C A B C, five each.
- **Memory.** PSS of every process in the scope 30 s after start, from `smaps_rollup`, JavaScript runtimes included. Shared
  system files are split between everyone who maps them, so WebKitGTK and GTK count in part. GPU memory is what the
  Intel driver has allocated for the processes. It is ordinary RAM here and not part of PSS, but the kernel moves it out while a window is idle. The race runs without mpv.
- **First frame.** From `exec` to the first captured screen that shows the page's headline in its color. The capture client
  sees every output frame, so the grain is about 17 ms. "Not cached" drops the app's own files from the page cache first. System
  libraries stay cached, which favors Electrobun.
- **Mouse release to pixels.** A virtual pointer clicks, and the clock stops at the first captured frame that differs. Vsync and capture are included.
- **CPU.** From the scope's `cpu.stat` over 20 s, mpv left out. Frames are screen updates per second.
- **Size.** Everything a user has to install, without system packages.

Raw runs are in `bench/raw`. To repeat: `bun bench/run.ts build && bun bench/run.ts all`.
