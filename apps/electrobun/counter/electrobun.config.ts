import type { ElectrobunConfig } from "electrobun";

export default {
  app: { name: "Counter", identifier: "studio.nochrome.counter", version: "1.0.0" },
  build: {
    mainProcess: "bun",
    bun: { entrypoint: "main.ts", minify: true },
    copy: { ".page": "views/main" },
    linux: { bundleCEF: false, bundleWGPU: false },
  },
  runtime: { rpcTransport: "native", exitOnLastWindowClosed: true },
  release: { generatePatch: false },
} satisfies ElectrobunConfig;
