# Contract

Everyone builds against this file. If it is wrong, tell the lead; do not quietly diverge.
Types live in `packages/protocol/src/index.ts` (TypeScript) and `native/host/types.blood` (Blood).

## Shape

```
React app (Bun) -> packages/react-blood (reconciler) -> stdin  JSON lines -> native/host (Blood, pkg/ui)
                <- events, acks                       <- stdout JSON lines <-
```

Bun spawns the host. stdin/stdout carry one JSON value per `\n`-ended line. stderr is for logs.
EOF on stdin makes the host quit; host exit makes Bun quit. Host watches fd 0 with `Shell.fd`, which
is one-shot per turn: do ONE bounded read per wake, never loop until it would block.

## Bun -> host

- `{"hello":{"title","w","h","minW","minH","bg","fonts":[{"face","path","weight","to"}]}}` first line, once.
  `face` is the name behind `font-`, `path` a file or installed families separated by commas, for the weights `weight` to `to`.
- `{"seq":n,"ops":[...]}` one per React commit, applied atomically, then drawn once. Ops are arrays:

| op | meaning |
|---|---|
| `["n",id,tag,props]` | create a node. tags: `box text button input img svg` |
| `["p",id,props]` | replace all props of a node |
| `["t",id,string]` | create or update a text leaf (`#text`) |
| `["a",parent,child]` | append (moves if already placed). parent 0 = root |
| `["i",parent,child,before]` | insert before (moves if already placed) |
| `["r",parent,child]` | remove and free the whole subtree |
| `["s",sid,style]` | define style `sid` before first use. A `sid` that no node uses any more may be defined again |
| `["title",string]` | window title |
| `["fonts",[...]]` | replaces the fonts of `hello` |
| `["boxes"]` | for tests: answer with a `boxes` event once this commit is shown |
| `["focus",id]` | focus a node |
| `["quit"]` | close |

Node ids are positive integers, never reused in a session. `div p span h1.. section main header aside
nav ul li label` -> `box`; `button`, `input`, `img`, `svg` keep their tag.

Props (all optional): `s` style id, `on` handler bitmask, `src` absolute path, `svg` full SVG document
text, `val` input value, `ph` placeholder, `label` accessible label, `dis` disabled, `k` stable key
string, `il` 1 for an inline element without a display class, `wp`/`hp` inline percent width/height (0..100), `x`/`y` unused.
`ve` edit number: `val` is a reply to the `change` with that `n`. The host ignores a `val` whose `ve`
(missing = 0) is older than its last edit, so a late echo never undoes newer typing.
`on` bits: 1 click, 2 pointer (down/move/up), 4 change, 8 submit (Enter), 16 focus/blur, 32 keydown,
64 double click.

## Host -> Bun

`{"e":"ready","w","h","scale"}`, `{"e":"click","id"}`, `{"e":"dbl","id"}`,
`{"e":"ptr","id","ph":"down|move|up|cancel","x","y","w","h"}` (x,y relative to the element; w,h its size),
`{"e":"change","id","v","n"}` (n counts edits of that field), `{"e":"submit","id"}`, `{"e":"focus","id"}`, `{"e":"blur","id"}`,
`{"e":"key","key","mods":{"ctrl","shift","alt","meta"}}` (DOM key names; only when no text field used it),
`{"e":"resize","w","h"}`, `{"e":"shown","seq","t"}` (t = CLOCK_MONOTONIC ns when the frame with that
commit was handed to the GPU), `{"e":"err","msg"}`, `{"e":"boxes","b":[[id,x,y,w,h],...]}`, `{"e":"closed"}`.
A click on a node without a handler goes to the nearest ancestor that has one; React bubbling then
happens on the Bun side.

## Style object (`s` op)

Produced by `packages/tailwind`, one per distinct class list. Numbers are px. Omitted = default.
Colors are integers `0xRRGGBBAA`.

- Layout: `d` `"row"|"col"|"grid"` (absent = block, which lays out as col), `cols` grid columns, `gap`,
  `gx`,`gy`, `ai` `"start|center|end|baseline|stretch"`, `as` align-self, `jc`
  `"start|center|end|between|around|evenly"`, `p` `[t,r,b,l]`, `m` `[t,r,b,l]`, `grow` 1, `shrink` 0|1, `hide` 1.
- Size: `w`/`h` px, `wp`/`hp` percent (100 = `w-full`), `minw maxw minh maxh`, `sq` 1 (aspect-square).
- Position: `rel` 1, `abs` 1 with `t r_ b l` px (`r_`, because `r` is radius).  `z`.
- Overflow: `ov` `"hidden"`, `sy` 1 (overflow-y-auto).
- Paint: `bg`, `fg`, `grad` `{from,to,dir:"r"|"b"}`, `bw`, `bc`, `r` radius (9999 = capsule), `op` 0..1,
  `sh` `{b,y,a}` shadow blur, offset, alpha.
- Text: `fs` size, `lh` line height px or `lr` as a multiple of the size (1.5 unless set), `fw` 1..1000, `ff` family name, `ta`
  `"left|center|right"`, `trunc` 1, `clamp` lines, `tab` 1 (tabular-nums), `ls` letter-spacing em or `lsp` px, `up` 1 uppercase.
- Picture: `fit` `"cover"|"contain"` (stretched without it).
- State: `hover`, `active`, `focus`, `ghover` (group-hover): partial `{bg,fg,bc,op}`. `group` 1. `cur` `"pointer"`.
- Motion: `tr` ms (spring settling time), `start` `{op,y}` entry state from `starting:`.

## CSS meaning the host must supply

- Color, `fs`, `lh`, `lr`, `fw`, `ff`, `ta`, `ls`, `lsp`, `up`, `tab` inherit from the parent.
- In a row, a child's width hugs unless `w`/`wp`/`grow`; its height fills when align is stretch (the
  default). In a col or block, a child's width fills unless sized or align is not stretch; height hugs.
- `grow` = Fill on the main axis. `abs` children leave the flow and sit in a stack over the parent box.
- A box whose children are only text leaves is one text run (concatenate them).

## Blood interfaces

How the files of `native/host` call each other.

- `Media.sync(mut m, t, mut sh)` after each applied commit; `Media.lookup(m, node_id) -> Option<ui.ImageId>` in draw.
- `draw(t, m, mut v)` declares the whole window. Node keys come from the node id, so identity is stable.
- `attach(n, button, mut v)` called by draw right after closing each node; `field(n, key, spec, mut v)` for inputs;
  `window_keys(mut v)` once per draw.
- Font faces: `faces.blood` gives every kind of text on the page (family, weight, line height, letter spacing, equal-width digits)
  a slot from `ui.FACE_USER`, matches weights as CSS does, and says which slots to register before the next frame.
- Local changes to `pkg/ui` go in `native/patches/NN-name.patch` (paths relative to `native/`), kept
  tiny and listed in the README. `scripts/sync-pkg` applies them.
