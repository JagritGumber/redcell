import { icons, type IconName as SetName, type IconPath } from "../../../../assets/icons.ts";

// The set has everything but a way down.
const SHAPES: Record<SetName | "chevron-down", readonly IconPath[]> = {
  ...icons, "chevron-down": [{ d: "M5.6 9.4L12 15.8L18.4 9.4", as: "stroke" }],
};
export type IconName = keyof typeof SHAPES;

/** Takes the text color around it. */
export const Icon = ({ name, className = "size-6" }: { name: IconName; className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    {SHAPES[name].map(({ d, as }) => as === "fill"
      ? <path key={`f${d}`} d={d} fill="currentColor" fillRule="evenodd" />
      : <path key={`s${d}`} d={d} fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />)}
  </svg>
);

/** The app mark: a kiln in clay with a mustard flame in its door. */
export const Mark = ({ className = "size-14" }: { className?: string }) => (
  <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
    <path d="M6 6H18V20H6Z" fill="#E9A23B" />
    {icons.kiln.map(({ d }) => <path key={d} d={d} fill="#C8451B" fillRule="evenodd" />)}
  </svg>
);
