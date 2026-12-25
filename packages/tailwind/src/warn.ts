const seen = new Set<string>();

/** Prints each distinct warning once per process. Pass it `resolve(...).warnings`. */
export function warn(messages: readonly string[]): void {
  for (const m of messages) {
    if (seen.has(m)) continue;
    seen.add(m);
    console.warn(`[tailwind] ${m}`);
  }
}

/** Forgets what was printed (tests, hot reload). */
export const resetWarnings = (): void => seen.clear();
