import type { ElectrobunConfig } from "electrobun";

export default {
  app: { name: "Kiln", identifier: "studio.nochrome.kiln", version: "1.0.0" },
  build: {
    mainProcess: "bun",
    bun: { entrypoint: "src/main.ts", minify: true },
    // scripts/page.ts writes .page/ (one HTML file, fonts, covers); the rest is read by the main process.
    copy: {
      ".page": "views/main",
      "../../assets/library.json": "library.json",
      "../../assets/music": "music",
    },
    linux: { bundleCEF: false, bundleWGPU: false },
  },
  // Native messaging: no localhost socket, no AES per message. The page gets a few small messages a second.
  runtime: { rpcTransport: "native", exitOnLastWindowClosed: true },
  release: { generatePatch: false },
} satisfies ElectrobunConfig;
