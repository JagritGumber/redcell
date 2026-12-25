// Run by engine.test.ts under bun and node: plays a file, prints pids, then waits to be killed.
import { spawn } from "node:child_process";
import { createEngine } from "../src/index.ts";

const engine = createEngine({ args: ["--ao=null"] });
engine.on((e) => {
  if (e.type !== "loaded") return;
  // A sibling that outlives us must not keep mpv's lifeline open.
  const sibling = spawn("sleep", ["30"], { stdio: "ignore", detached: true });
  console.log(JSON.stringify({ mpv: engine.pid, sibling: sibling.pid }));
});
engine.load(process.argv[2]!);
