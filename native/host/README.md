# host

The generic window program. It reads JSON lines from stdin, keeps a tree of nodes, draws it with
`pkg/ui`, and writes events to stdout. It knows nothing about any app. The wire format is in
[docs/CONTRACT.md](../../docs/CONTRACT.md).

| File | What it does |
|---|---|
| `main.blood` | the loop: read, apply, upload, present, report |
| `wire.blood` | JSON to props, styles and `hello`; events to JSON |
| `tree.blood` | the ops, and the links between nodes |
| `draw.blood`, `style.blood` | the tree as `ui.View` calls |
| `input.blood` | pointer, keys and text fields |
| `faces.blood` | which font file and settings each kind of text gets |
| `media.blood` | images and icons |
| `types.blood` | the types they share |

## Build and test

```bash
source scripts/env.sh
cd native
blood test host
../scripts/heavy blood build host.main --dev -o ../.cache/host    # drop --dev for a release build
```

## Environment

| Variable | Effect |
|---|---|
| `REDCELL_HEADLESS=1` | render offscreen at 1x with no window and no display server |
| `REDCELL_SHOT=path` | save one PNG after the first commit is shown and 400 ms pass without another. Needs `REDCELL_HEADLESS=1`: the renderer keeps no readable copy of a real window, so use a screenshot tool for those. |
| `REDCELL_SHOT_MS=N` | that pause in ms |
| `REDCELL_TIMING=1` | print `timing in NS` when a commit is about to be read and `timing out NS` when events were written, on stderr (CLOCK_MONOTONIC; `bench/run.ts counter` uses it) |

## Behaviour worth knowing

- The first line must be `hello`. Without it the window opens with defaults and an `err` is sent.
- A line that is not valid JSON changes nothing. An op that does not fit the tree is skipped with an
  `err`, and the other ops of that commit still apply.
- `shown` carries the newest `seq` in the frame, so commits that land together get one `shown`.
- A new node has `parent == UNPLACED` until it is placed. The root's style is `ROOT_STYLE`, which holds
  the `bg` from `hello`.
- After sending input the host waits up to 10 ms (4 ms for pointer moves) for React's commit before it draws, so a click and its
  result share one frame (`answered` in `main.blood`). A stopped or busy Bun process costs that
  once: the host does not wait again until it hears from Bun.
- The process exits with 0 on `quit`, a closed window, or the end of stdin, and 2 if no window opens.

## Limits

A page can be wrong without taking the machine down. Past a limit the op, line or file is refused and an
`err` says so. The constants are in `types.blood`.

| What | Limit |
|---|---|
| nodes | 100,000 |
| styles | 65,536 |
| text held by all nodes | 4 MB (laying out visible text takes about 45 times its size) |
| one line | 64 MB |
| one picture file | 64 MB, and it must be a regular file (no device or pipe) |
| depth | 512 levels. Deeper elements stay in the tree but are not drawn, **without an `err`** |

`bun tests/break/bridge/cases.ts` sends the inputs these exist for.

## Local changes to `pkg/ui`

`scripts/sync-pkg` applies `native/patches/*.patch` in order. The host tree's own patch is
`20-quiet-message.patch`: `on` may set `cmds.quiet` when a timer or fd message changed nothing, and the
runner then neither declares nor presents a frame. Without it every read of a partial line would redraw
the window, so a 200 KB commit through a pipe would cost four frames.

`30-input.patch` is for `input.blood`: `on_window_key` hears the keys nothing used, `control_hints` sets
the hand cursor and keeps clickable boxes out of the Tab order, and a caret inside a field keeps its
place when the app rewrites the value.

`40-text.patch` lets a face carry a line height, letter spacing, weight and equal-width digits, laid out like a CSS line box.
`50-long-words.patch` lets a word wider than its box run over the edge instead of breaking it.
