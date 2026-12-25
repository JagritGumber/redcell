import type { ReactNode } from "react";
import type { Style } from "../../protocol/src/index.ts";
import { FakeHost } from "../src/fake-host.ts";
import { createRoot, flushSync, type RootOptions } from "../src/index.ts";

/** A tiny resolver, so that these tests do not depend on packages/tailwind. */
export const classes = (cls: string): { style: Style; warnings: string[] } => {
  const style: Style = {};
  const warnings: string[] = [];
  for (const c of cls.split(" ")) {
    const w = /^w-(\d+)$/.exec(c);
    if (w) style.w = +w[1]! * 4;
    else if (c === "w-full") style.wp = 100;
    else if (c === "flex") style.d = "row";
    else warnings.push(`unknown class ${c}`);
  }
  return { style, warnings };
};

export function mount(el: ReactNode, options: RootOptions = {}) {
  const fake = new FakeHost();
  const logs: string[] = [];
  const logger = { warn: (m: string) => { logs.push(m); }, error: (m: string, e?: unknown) => { logs.push(e === undefined ? m : `${m}: ${e}`); } };
  const root = createRoot({ transport: fake, classNames: classes, logger, ...options });
  const render = (next: ReactNode) => { flushSync(() => root.render(next)); };
  render(el);
  return { fake, root, render, logs, ops: () => fake.batches.flatMap((b) => b.ops), last: () => fake.batches.at(-1)!.ops };
}

export const tick = () => Bun.sleep(5);
