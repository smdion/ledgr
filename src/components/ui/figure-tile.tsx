import type { ReactNode } from "react";

/** One figure tile: its name and "?" above, the figure, and one short note under it. */
export function SimulationFigure({
  name,
  tip,
  note,
  children,
}: {
  name: string;
  tip: ReactNode;
  note: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="min-w-[7rem]">
      <div className="text-caption text-faint flex items-center gap-0.5 font-medium tracking-wide uppercase">
        {name}
        {tip}
      </div>
      <div className="text-primary text-lg leading-7 font-semibold tabular-nums">
        {children}
      </div>
      <div className="text-caption text-muted">{note}</div>
    </div>
  );
}
