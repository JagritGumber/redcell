import { Icon, type IconName } from "./Icon.tsx";

interface Props { icon: IconName; title?: string; text: string; action?: string; onAction?(): void }

/** What an empty screen says, and the way out of it. */
export const Notice = ({ icon, title, text, action, onAction }: Props) => (
  <div className="flex max-w-xl flex-col items-start gap-4 transition duration-500 starting:translate-y-3 starting:opacity-0">
    <div className="mb-4 flex size-44 items-center justify-center rounded-full bg-clay text-cream"><Icon name={icon} className="size-20" /></div>
    {title && <h2 className="line-clamp-3 font-display text-[32px] leading-10 font-bold text-ink">{title}</h2>}
    <p className="text-lg leading-7 text-ink-2">{text}</p>
    {action && (
      <button type="button" onClick={onAction}
        className="mt-3 flex h-12 cursor-pointer items-center rounded-full bg-clay px-6 text-base font-semibold text-cream transition duration-200 hover:bg-clay-2 active:bg-oxblood">
        {action}
      </button>
    )}
  </div>
);
