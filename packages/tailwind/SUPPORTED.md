# Supported Tailwind classes

Generated from `src/utilities.ts` by `bun run gen`. 43 utility families. Anything else gives a
warning that names the class. Values and conflicts are tested against tailwindcss 4.3.5.

## Layout

| Classes | Notes |
|---|---|
| `block` `flex` `grid` `hidden` |  |
| `flex-row` `flex-col` |  |
| `flex-1` `flex-auto` `flex-initial` `flex-none` | `flex-1` and `flex-auto` both mean grow; there is no zero basis |
| `grow` `grow-0` `shrink` `shrink-0` |  |
| `grid-cols-N` `grid-cols-none` | equal columns only |
| `gap-*` `gap-x-*` `gap-y-*` | ignored without `flex` or `grid`, as in CSS |
| `items-*` |  |
| `self-*` |  |
| `justify-*` |  |
| `relative` `absolute` `static` |  |
| `inset-*` `inset-x-*` `inset-y-*` `top-*` `right-*` `bottom-*` `left-*` | px only, and only with `absolute` |
| `z-N` |  |
| `overflow-hidden` `overflow-visible` `overflow-y-auto` |  |

## Spacing

| Classes | Notes |
|---|---|
| `p-*` `px-*` `py-*` `ps-*` `pe-*` `pt-*` `pr-*` `pb-*` `pl-*` |  |
| `m-*` `mx-*` `my-*` `ms-*` `me-*` `mt-*` `mr-*` `mb-*` `ml-*` | no negative or `auto` margins |

## Size

| Classes | Notes |
|---|---|
| `w-*` `h-*` `size-*` |  |
| `min-w-*` `max-w-*` `min-h-*` `max-h-*` | px only, so no `max-w-full` |
| `aspect-square` `aspect-auto` |  |

## Paint

| Classes | Notes |
|---|---|
| `bg-COLOR` `bg-COLOR/N` |  |
| `text-COLOR` |  |
| `border-COLOR` | without one, the border takes the text color of the same class list |
| `bg-linear-to-r` `bg-linear-to-b` with `from-COLOR` `to-COLOR` | two stops; the host blends in sRGB, browsers in OKLab |
| `border` `border-N` `border-solid` | all four sides together |
| `rounded` `rounded-*` | all four corners together |
| `shadow` `shadow-*` `shadow-COLOR/N` | first layer only, no spread, always black |
| `opacity-N` |  |

## Text

| Classes | Notes |
|---|---|
| `text-xs` to `text-9xl`, `text-[Npx]`, `text-SIZE/LEADING` | `text-[Npx]` alone assumes the page default line height of 1.5 |
| `leading-*` | a multiple needs a text size in the same class list, else 16px is assumed |
| `tracking-*` |  |
| `font-normal` to `font-black` |  |
| `font-sans` `font-display` |  |
| `text-left` `text-center` `text-right` |  |
| `truncate` `whitespace-nowrap` `whitespace-normal` | `whitespace-nowrap` shows an ellipsis when the text does not fit |
| `line-clamp-N` | no effect together with `block`, `flex` or `grid`, as in CSS |
| `uppercase` `tabular-nums` |  |

## Interaction and motion

| Classes | Notes |
|---|---|
| `group` |  |
| `cursor-pointer` `cursor-default` |  |
| `transition` `transition-*` | the host springs every property that can animate, whichever is named |
| `duration-N` |  |
| `ease-*` | accepted, no effect: motion is a spring |
| `select-none` `object-cover` `flex-nowrap` `outline-none` `antialiased` | accepted, no effect |

## Variants

| Classes | Notes |
|---|---|
| `hover:` `active:` `focus:` `focus-visible:` `group-hover:` | colors and opacity only; `focus:` and `focus-visible:` are the same state |
| `starting:opacity-N` `starting:translate-y-N` | needs a transition that covers the property, as in CSS |

## Values

- Spacing and sizes: steps of 0.25 (1 = 4px), `px`, `[Npx]`, `[Nrem]`. `w`, `h` and `size` also take
  `full`, fractions and `[N%]`. `w`, `min-w` and `max-w` take `3xs` to `7xl`.
- Design tokens (`theme.css`): `paper`, `paper-2`, `paper-3`, `ink`, `ink-2`, `ink-3`, `clay`, `clay-2`, `sun`, `oxblood`, `ember`, `cream`.
- Tailwind colors: `neutral`, `stone`, `amber`, `orange`, `red` (50 to 950), `black`, `white`, `transparent`.
- Arbitrary colors: `[#rgb]`, `[#rrggbb]`, `[#rrggbbaa]`, `[oklch(L_C_H)]`. Any color takes `/N` or `/[0.35]`.

## Conflicts

As in CSS, the order inside `className` does not matter; the order of Tailwind's stylesheet does.

- The narrower class wins: `px-*` over `p-*`, `pt-*` over `py-*`, `gap-x-*` over `gap-*`, `w-*` over `size-*`,
  `grow-0` over `flex-1`, `leading-*` over the line height of `text-*`.
- Two classes for the same property: the one later by name wins, with numbers compared as numbers.
  `p-10` beats `p-4`, `bg-ink` beats `bg-clay`, `hidden` beats `flex`. Do not rely on it; pick one in React.
- States layer in this order, last wins: `group-hover`, `hover`, `focus`, `focus-visible`, `active`.
