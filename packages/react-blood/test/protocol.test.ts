import { expect, test } from "bun:test";
import { encode, type Op } from "../../protocol/src/index.ts";
import { FakeHost } from "../src/fake-host.ts";
import { LineReader, parseMessage } from "../src/lines.ts";

const read = (chunks: Uint8Array[]) => {
  const good: unknown[] = [], bad: string[] = [];
  const r = new LineReader((v) => good.push(v), (l) => bad.push(l));
  for (const c of chunks) r.push(c);
  r.end();
  return { good, bad };
};
const bytes = (s: string) => new TextEncoder().encode(s);

test("a message is one line, whatever is in its strings", () => {
  const line = encode({ seq: 1, ops: [["t", 1, "a\nb\u2028ü 🎵"]] });
  expect(line.indexOf("\n")).toBe(line.length - 1);
  expect(read([bytes(line)]).good).toEqual([{ seq: 1, ops: [["t", 1, "a\nb\u2028ü 🎵"]] }]);
});

test("lines survive any chunking, also inside a UTF-8 character", () => {
  const msgs = [{ e: "change", id: 1, v: "né🎵" }, { e: "closed" }];
  const all = bytes(msgs.map((m) => JSON.stringify(m) + "\n").join(""));
  for (let size = 1; size < all.length; size++) {
    const chunks = [];
    for (let i = 0; i < all.length; i += size) chunks.push(all.slice(i, i + size));
    expect(read(chunks).good).toEqual(msgs);
  }
});

test("a bad line does not take its neighbours with it", () => {
  const { good, bad } = read([bytes('{"a":1}\n{oops\n\n{"a":2}\n{"cut":')]);
  expect(good).toEqual([{ a: 1 }, { a: 2 }]);
  expect(bad).toEqual(["{oops", '{"cut":']);
});

test("parseMessage rejects wrong shapes", () => {
  for (const m of [null, 3, [], {}, { e: "nope" }, { e: "click" }, { e: "click", id: "1" }, { e: "change", id: 1 }, { e: "ptr", id: 1, ph: "hover", x: 0, y: 0, w: 1, h: 1 }]) {
    expect(parseMessage(m)).toBeNull();
  }
  expect(parseMessage({ e: "click", id: 4 })).toEqual({ e: "click", id: 4 });
});

test("the fake host catches broken op streams", () => {
  const run = (...ops: unknown[]) => {
    const h = new FakeHost();
    h.send(encode({ hello: { title: "t", w: 1, h: 1 } }));
    h.send(encode({ seq: 1, ops: ops as Op[] }));
    return h.violations.join("; ");
  };
  const box = [["n", 1, "box", {}], ["a", 0, 1]];
  expect(run(...box)).toBe("");
  expect(run(["a", 0, 9])).toContain("unknown id 9");
  expect(run(...box, ["r", 0, 1], ["r", 0, 1])).toContain("freed id 1");
  expect(run(...box, ["r", 0, 1], ["n", 1, "box", {}])).toContain("used before");
  expect(run(["n", 1, "box", { s: 1 }], ["a", 0, 1])).toContain("before it was defined");
  expect(run(["s", 1, {}], ["n", 1, "box", { s: 1 }], ["a", 0, 1], ["s", 1, {}])).toContain("while in use");
  expect(run(["n", 1, "box", {}])).toContain("never placed");
  expect(run(...box, ["a", 1, 1])).toContain("contain itself");
  expect(run(...box, ["t", 2, "x"], ["i", 0, 2, 7])).toContain("unknown id 7");
  expect(run(["n", 1, "box", { wp: 101 }], ["a", 0, 1])).toContain("outside");
  expect(run(["n", 1, "img", { src: "a.png" }], ["a", 0, 1])).toContain("not absolute");
});
