# Third-party notices

nochrome is under the [MIT License](LICENSE). The code, covers, music, song titles, artist names and icons were made for
this project. The covers and the music come out of the scripts in `tools/gen`, without samples or stock pictures. They
are under the same licence.

This file lists what comes from others.

## In this repository

### Blood

`native/patches/*.patch` change files of Blood's `pkg/ui` and contain lines from them. Source: <https://github.com/anomalyco/blood>

Copyright (c) 2026 Anomaly. MIT License, text below.

### Tailwind CSS

`packages/tailwind/src/defaults.ts` holds default values generated from Tailwind's `theme.css`. Source: <https://github.com/tailwindlabs/tailwindcss>

Copyright (c) Tailwind Labs, Inc. MIT License, text below.

### Fonts

`assets/fonts` holds static cuts of two variable fonts, reduced to Latin characters. SIL Open Font License 1.1. The licence texts lie beside the fonts.

- Bricolage Grotesque, Copyright 2022 The Bricolage Grotesque Project Authors (<https://github.com/ateliertriay/bricolage>):
  [BricolageGrotesque-OFL.txt](assets/fonts/BricolageGrotesque-OFL.txt)
- Figtree, Copyright 2022 The Figtree Project Authors (<https://github.com/erikdkennedy/figtree>): [Figtree-OFL.txt](assets/fonts/Figtree-OFL.txt)

### Wayland protocol files

`bench/protocols/wlr-screencopy-unstable-v1.xml` (Copyright 2018 Simon Ser, 2019 Andri Yngvason) and
`bench/protocols/wlr-virtual-pointer-unstable-v1.xml` (Copyright 2019 Josef Gajdusek) carry their own MIT style licence at the top.

## Downloaded or used, not in this repository

`bun run setup` fetches Blood (MIT, with its own `THIRD-PARTY-NOTICES.md`), wgpu-native (MIT or Apache 2.0) and the npm packages in `bun.lock`.
Kiln starts the mpv that is installed on the system (GPL or LGPL, depending on how it was built). The comparison builds fetch Electron and Electrobun.

`dist/kiln` contains compiled parts of Bun, React, Blood and wgpu-native. Bun links JavaScriptCore, which is partly LGPL 2. No built
program is published here. Whoever passes one on has to add those projects' notices.

## MIT License text

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
