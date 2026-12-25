#!/usr/bin/env bun
// Runs an app with hot reload:  bun packages/dev/src/cli.ts apps/player/src/native.tsx [app arguments]
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const [file, ...rest] = process.argv.slice(2);
if (!file || !existsSync(file)) {
  console.error(file ? `no such file: ${file}` : "usage: bun packages/dev/src/cli.ts ENTRY [app arguments]");
  process.exit(2);
}
const entry = resolve(file);
// The app sees the arguments it would get from `bun ENTRY ...`.
process.argv.splice(1, process.argv.length, entry, ...rest);
// React chooses its build when it is first loaded; Fast Refresh needs the development one.
process.env.NODE_ENV = "development";

const { startDev } = await import("./session.ts");
const { placeIn, sourceStack } = await import("./errors.ts");
const { setLocator } = await import("../../react-blood/src/log.ts");
setLocator(placeIn);

// Errors from event handlers and effects reach the console; name source lines there too.
for (const level of ["error", "warn"] as const) {
  const print = console[level].bind(console);
  console[level] = (...args: unknown[]) => print(...args.map((a) => {
    const stack = a instanceof Error ? sourceStack(a) : [];
    return stack.length ? `${(a as Error).name}: ${(a as Error).message}\n    ${stack.join("\n    ")}` : a;
  }));
}

await startDev(entry);
console.log("[dev] ready: save a component to see it change");
