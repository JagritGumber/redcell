// The same counter with a clock on every step of a click. Prints one JSON line per click on stdout.
// Host times come from its stderr (NOCHROME_TIMING=1): `in NS` read a commit, `out NS` wrote events.
// `shown.t` in the protocol is the host's clock when the frame went to the GPU.
import { dlopen, FFIType, ptr } from "bun:ffi";
import { createRoot, findHost, type Transport, type TransportHandlers } from "../../packages/react-blood/src/index.ts";
import { Counter, hello } from "./app.tsx";

const libc = dlopen("libc.so.6", { clock_gettime: { args: [FFIType.i32, FFIType.ptr], returns: FFIType.i32 } });
const spec = new BigInt64Array(2);
const at = ptr(spec);
/** CLOCK_MONOTONIC in ns, the clock of the host and of bench/firstframe.c. */
const now = () => { libc.symbols.clock_gettime(1, at); return Number(spec[0]! * 1_000_000_000n + spec[1]!); };

if (process.argv[2] === "clock") { // for the harness, which checks this clock against another program's
  console.log(now());
  process.exit(0);
}

let click: { got: number; sent: number } | undefined;
const hostIn: number[] = [], hostOut: number[] = [];

class Timed implements Transport {
  #proc = Bun.spawn([findHost()], { stdin: "pipe", stdout: "pipe", stderr: "pipe", env: { ...process.env, NOCHROME_TIMING: "1" } });
  queued = 0;
  start(h: TransportHandlers) {
    void (async () => {
      for await (const chunk of this.#proc.stdout) {
        const t = now(), text = Buffer.from(chunk).toString();
        if (text.includes('"click"')) click = { got: t, sent: 0 };
        h.data(chunk);
        const shown = /"e":"shown","seq":\d+,"t":(\d+)/.exec(text);
        if (shown && click?.sent) report(click, Number(shown[1]));
      }
    })();
    void (async () => {
      let tail = "";
      for await (const chunk of this.#proc.stderr) {
        const lines = (tail + Buffer.from(chunk).toString()).split("\n"); tail = lines.pop()!;
        for (const l of lines) {
          const m = /^timing (in|out) (\d+)$/.exec(l);
          if (m) (m[1] === "in" ? hostIn : hostOut).push(Number(m[2])); else console.error(l);
        }
      }
    })();
    void this.#proc.exited.then((code) => h.exit(code, `exit code ${code}`));
  }
  send(line: string) {
    void this.#proc.stdin.write(line); void this.#proc.stdin.flush();
    if (click && !click.sent) click.sent = now();
  }
  close() { void this.#proc.stdin.end(); }
}

/** Waits a moment, because the host's stderr comes on another pipe. */
function report(c: { got: number; sent: number }, shown: number) {
  click = undefined;
  setTimeout(() => {
    const out = hostOut.findLast((t) => t <= c.got), read = hostIn.find((t) => t >= c.got && t <= shown);
    console.log(JSON.stringify({ hostOut: out, bunGot: c.got, bunSent: c.sent, hostIn: read, shown }));
  }, 30);
}

createRoot({ ...hello, transport: new Timed(), exitOnClose: true }).render(<Counter />);
