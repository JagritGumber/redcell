# redcell

![Kiln, a music player, showing a shelf of fourteen records](media/library.png)

This is a music player written in React, in a window that contains no web browser.

[Bun](https://bun.sh) runs the React code. [Blood](https://github.com/anomalyco/blood), a new programming language, draws
the window on the GPU. The two are separate programs that talk over a pipe. You write normal components with
Tailwind classes, save the file, and the open window changes while the song plays on.

[Watch that happen, 11 seconds](media/hot-reload.mp4) · [The programs and libraries that are loaded](docs/NO-BROWSER.txt)

**This is a prototype.** I made it to see if it could work, and I may stop at any point. It has been tried on one Linux laptop, and Blood is weeks old. Do not build a product on it.

## Run it

You need Linux on x86-64 with Wayland, a Vulkan driver and a systemd user session. The Arch package names, other
systems call them differently:

- to build: `git curl unzip patch clang binutils wayland libxcb libxkbcommon freetype2 harfbuzz fontconfig vulkan-icd-loader`,
  and [Bun](https://bun.sh). Clang must be 19 or newer.
- to play: `mpv`, and `ffmpeg` for your own music
- optional: a stable Rust (`rust` or `rustup`). With it, setup builds a smaller wgpu. The numbers below use that one.

```bash
bun run setup          # once: downloads Blood, wgpu and the npm packages into this folder
bun run build          # once: makes dist/kiln
bun run start          # the player, with sound
bun run start ~/Music  # the same with your own files
```

```bash
bun run dev            # hot reload: save a file under apps/player/src
bun run test
```

Setup took a minute and a half from an empty folder, the first build 15 seconds. Both keep everything they download or make inside
this folder. When you play your own music, Kiln keeps the covers and tags it found in `~/.cache/kiln`.

## Measured

Kiln, the player, built three times from the same React source. Medians of five runs on the same laptop.

| | redcell | Electrobun | Electron |
|---|---:|---:|---:|
| Memory, all processes (PSS) | 84 MB | 307 MB | 296 MB |
| Start to first visible frame | 149 ms | 602 ms | 485 ms |
| The same, app files not cached | 358 ms | 1296 ms | 956 ms |
| Size on disk | 115 MB | 167 MB, plus the system's WebKit | 310 MB |
| Click to changed pixels | 28 ms | 46 ms | 32 ms |
| Click to changed pixels, 90th percentile | **46 ms** | 65 ms | 41 ms |
| CPU while paused, of one core | **0.44%** | 0.92% | 0.08% |

**Where it loses.** Electron has faster clicks at the 90th percentile and does less while paused. The lead in the
median click is too small to call a win. With only one button on the screen, redcell holds more GPU memory
than either: 43 MB against 33 and 36.

**What React costs.** Next to the same one-button window written in Blood alone, React and Bun add 33 MB of memory, 86 MB on disk and 0.9 ms
per click.

**Hot reload.** From save to changed window: 14 ms in the median and 33 ms at the 90th percentile for a small component, 20 to 150 ms in Kiln.

The mpv that plays the sound is left out for all three. The method and every single run are in [BENCHMARKS.md](BENCHMARKS.md).

## Known gaps

**Platform**
- Tried on one laptop only: CachyOS (Arch-based), Hyprland, Intel graphics. No other Linux desktop, no macOS, no Windows.
- No input methods, so no Chinese or Japanese typing. No screen reader support.
- Tab only visits controls that are on screen, and the keyboard cannot scroll a list.
- F11, Ctrl+Q, media keys, right click and middle click do not reach the app.

**Text**
- Lines break at spaces only, not after a hyphen. Text beside a `<b>` or `<a>` is one line and does not wrap.
- `line-clamp` cuts long text without an ellipsis from two lines on.
- Chinese, Japanese and Korean come from an installed font. Emoji in color are blank, Arabic letters are not joined.

**Layout and style**
- `absolute` is placed against the direct parent, whatever its position.
- Common layouts match Chromium closely, unusual nestings do not: a fixed-width item in a row never shrinks, margins never collapse into
  each other, and a percent size counts its own margin. An image needs both sizes.
- Text color and percent sizes change at once, they do not animate.
- A cover that shrinks back into the bar is blurred on its way.
- `placeholder:` classes are ignored.

**React**
- No portals. A prop or an element without a meaning here is named in a warning. `<div>`, `<button>`, `<input type="text">`, `<img>` and `<svg>` exist, a `<select>`, a checkbox or a `<video>` does not. `<textarea>` is a single line.
- Refs give a small stand-in, not a DOM element, so libraries that touch the DOM will not run.
- An element more than 512 levels deep is not drawn, without a message. Other [limits](native/host/README.md#limits) do report themselves.

**Kiln**
- Likes, volume and the queue are forgotten when it closes. Songs do not run into each other without a gap.
- While a folder is scanned the first time the window is empty. A file that will not play stops the album.
- The volume has no keyboard control.

**Blood** is weeks old. The host needs eight patches to its UI package, in `native/patches`.

## How it works

```
 your components ─ React ─ packages/react-blood ──ops──▶ native/host ─ pkg/ui ─ GPU
     (Bun)                 packages/tailwind    ◀─events─  (Blood)
```

- `packages/react-blood` is a React renderer (`react-reconciler`). A commit becomes one line of small
  operations: make a node, move it, change its props.
- `packages/tailwind` turns class names into plain style objects. [SUPPORTED.md](packages/tailwind/SUPPORTED.md)
  lists what works. Anything else warns once, by name.
- `native/host` draws any such tree. It knows nothing about the player. Hover, press, scrolling, typed text
  and animation happen in it, so they keep working while JavaScript is busy or stopped.
- After a click the host waits up to 10 ms for React's answer, so both land in the same frame.
- `packages/audio` drives an installed mpv. `packages/dev` does hot reload with React Fast Refresh.

Hot reload covers components. A change to the entry file, to what it imports directly without components, or to
`packages/*` needs a restart. The protocol is in [docs/CONTRACT.md](docs/CONTRACT.md).

![Now playing](media/now-playing.png)

## Licence

[MIT](LICENSE). The covers, the music and the artist names in Kiln were made up for this project. Fonts and other people's code are listed in
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
