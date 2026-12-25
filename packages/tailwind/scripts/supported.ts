import { TABLE } from "../src/utilities.ts";
import { tokens } from "../src/theme.ts";

const named = (prefix: string) => [...tokens.keys()].filter((k) => k.startsWith(prefix)).map((k) => `\`${k.slice(prefix.length)}\``).join(", ");

export function supportedMarkdown(): string {
  const count = TABLE.reduce((n, t) => n + t.rows.length, 0);
  return `# Supported Tailwind classes

Generated from \`src/utilities.ts\` by \`bun run gen\`. ${count} utility families. Anything else gives a
warning that names the class. Values and conflicts are tested against tailwindcss 4.3.5.

${TABLE.map((t) => `## ${t.title}\n\n| Classes | Notes |\n|---|---|\n${t.rows.map(([u, , note]) => `| ${u} | ${note ?? ""} |`).join("\n")}\n`).join("\n")}
## Values

- Spacing and sizes: steps of 0.25 (1 = 4px), \`px\`, \`[Npx]\`, \`[Nrem]\`. \`w\`, \`h\` and \`size\` also take
  \`full\`, fractions and \`[N%]\`. \`w\`, \`min-w\` and \`max-w\` take \`3xs\` to \`7xl\`.
- Design tokens (\`theme.css\`): ${named("--color-")}.
- Tailwind colors: \`neutral\`, \`stone\`, \`amber\`, \`orange\`, \`red\` (50 to 950), \`black\`, \`white\`, \`transparent\`.
- Arbitrary colors: \`[#rgb]\`, \`[#rrggbb]\`, \`[#rrggbbaa]\`, \`[oklch(L_C_H)]\`. Any color takes \`/N\` or \`/[0.35]\`.

## Conflicts

As in CSS, the order inside \`className\` does not matter; the order of Tailwind's stylesheet does.

- The narrower class wins: \`px-*\` over \`p-*\`, \`pt-*\` over \`py-*\`, \`gap-x-*\` over \`gap-*\`, \`w-*\` over \`size-*\`,
  \`grow-0\` over \`flex-1\`, \`leading-*\` over the line height of \`text-*\`.
- Two classes for the same property: the one later by name wins, with numbers compared as numbers.
  \`p-10\` beats \`p-4\`, \`bg-ink\` beats \`bg-clay\`, \`hidden\` beats \`flex\`. Do not rely on it; pick one in React.
- States layer in this order, last wins: \`group-hover\`, \`hover\`, \`focus\`, \`focus-visible\`, \`active\`.
`;
}
