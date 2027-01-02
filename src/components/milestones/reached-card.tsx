"use client";

import { Card } from "@/components/ui/card";
import { SectionHeading } from "@/components/ui/section-heading";
import type { MilestoneExtras } from "@/components/milestones/milestone-detail";
import { MilestoneRow } from "@/components/milestones/milestone-row";
import { WonTile } from "@/components/milestones/milestone-tile";
import type {
  DatedWin,
  MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones.types";

/** Every milestone reached: the dated ones as tiles, oldest first, then the rules met today. */
export function ReachedCard({
  won,
  rules,
  firstYear,
  extrasOf,
}: {
  won: readonly DatedWin[];
  rules: readonly MilestoneResult[];
  /** The first year on record: what was met by then has no known year. */
  firstYear: number | undefined;
  extrasOf: (result: MilestoneResult) => MilestoneExtras;
}) {
  const isNew = (r: MilestoneResult) => extrasOf(r).firstReached?.isNew;
  const fresh = [
    ...won.filter((win) => win.opens).map((win) => win.result),
    ...rules,
  ]
    .filter(isNew)
    .map((r) => r.title);
  // What the card shows, so the count can be checked by eye.
  const count = won.length + rules.length;
  const latest = won.at(-1);
  const beside =
    fresh.length > 0
      ? `New: ${fresh.join(", ")}`
      : latest && latest.year !== firstYear
        ? `Latest: ${latest.label}, ${latest.year}`
        : null;
  return (
    <Card title="What You've Reached" titleAs="h2">
      {count === 0 ? (
        <p className="text-secondary text-sm">
          None reached yet. They&apos;ll show here as you get to them.
        </p>
      ) : (
        <>
          <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-0.5">
            <p className="text-primary text-2xl font-semibold">
              {count} {count === 1 ? "milestone" : "milestones"} reached
            </p>
            {beside && <p className="text-secondary text-sm">{beside}</p>}
          </div>
          {won.length > 0 && (
            <ol
              aria-label="Reached so far"
              className="grid grid-cols-2 gap-2 lg:grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))]"
            >
              {won.map((win) => (
                <WonTile
                  key={`${win.result.id}-${win.label}`}
                  win={win}
                  isFirstYear={win.year === firstYear}
                  extras={extrasOf(win.result)}
                />
              ))}
            </ol>
          )}
          {rules.length > 0 && (
            <section className={won.length > 0 ? "mt-4" : ""}>
              <SectionHeading as="h3" className="mb-1">
                Rules you meet today
              </SectionHeading>
              <ul className="grid items-start gap-x-6 lg:grid-cols-2 2xl:grid-cols-3">
                {rules.map((r) => (
                  <MilestoneRow key={r.id} result={r} extras={extrasOf(r)} />
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Card>
  );
}
