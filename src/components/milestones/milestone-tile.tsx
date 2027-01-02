"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { ProgressBar } from "@/components/ui/card";
import {
  DisclosureButton,
  DisclosureChevron,
} from "@/components/ui/disclosure-button";
import { FocusLink } from "@/components/ui/focus-link";
import {
  MilestoneDetail,
  NewPill,
  useMilestoneReveal,
  type MilestoneExtras,
} from "@/components/milestones/milestone-detail";
import type {
  DatedWin,
  MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones.types";
import { STATUS_COLORS } from "@/lib/utils/colors";

const WON = `${STATUS_COLORS.green.bg} flex w-full flex-col rounded-lg px-3 py-2.5 hover:opacity-90`;

/** A tile that opens into its milestone's detail, taking the whole row while open. */
function OpeningTile({
  result,
  extras,
  className,
  children,
}: {
  result: MilestoneResult;
  extras: MilestoneExtras;
  className: string;
  children: (isOpen: boolean) => ReactNode;
}) {
  const { ref, open, toggle } = useMilestoneReveal<HTMLLIElement>(result.id);
  return (
    <li
      ref={ref}
      className={`rounded-lg ${open ? "bg-surface-sunken col-span-full" : ""}`}
    >
      <DisclosureButton
        open={open}
        onToggle={toggle}
        chevron="none"
        className={`${className} ${open ? "" : "h-full"}`}
      >
        {children(open)}
      </DisclosureButton>
      {open && (
        <MilestoneDetail result={result} className="px-3 py-2.5" {...extras} />
      )}
    </li>
  );
}

/** A milestone reached, led by its year. */
export function WonTile({
  win: { result, year, label, opens, isBelowNow },
  isFirstYear,
  extras,
}: {
  win: DatedWin;
  /** The first year on record: it may have been reached before. */
  isFirstYear: boolean;
  extras: MilestoneExtras;
}) {
  const face = (
    <>
      <span className="flex items-start justify-between gap-2">
        <span className="text-primary text-xl font-semibold tabular-nums">
          {isFirstYear ? `By ${year}` : year}
        </span>
        <Check
          aria-hidden
          className={`mt-1 h-4 w-4 shrink-0 ${STATUS_COLORS.green.text}`}
        />
      </span>
      <span className="text-primary block text-sm font-medium">
        {label}
        {opens && extras.firstReached?.isNew && <NewPill />}
      </span>
      {isBelowNow && (
        <span className="text-secondary block text-xs">Currently below</span>
      )}
    </>
  );
  if (opens)
    return (
      <OpeningTile result={result} extras={extras} className={WON}>
        {() => face}
      </OpeningTile>
    );
  return (
    <li>
      <FocusLink
        focus={{ topic: "milestone", milestoneId: result.id }}
        className={`${WON} h-full`}
      >
        {face}
      </FocusLink>
    </li>
  );
}

/** A milestone the plan reaches, led by the year it gets there. */
export function ComingTile({
  result,
  extras,
}: {
  result: MilestoneResult;
  extras: MilestoneExtras;
}) {
  const { headline, progress, expectedYear } = result;
  const title = result.expectedLabel ?? result.title;
  return (
    <OpeningTile
      result={result}
      extras={extras}
      className="bg-surface-sunken hover:bg-surface-strong grid w-full grid-cols-[3.5rem_minmax(0,1fr)_1rem] gap-x-2 rounded-lg px-3 py-2.5"
    >
      {(isOpen) => (
        <>
          <span className="text-primary text-xl font-semibold tabular-nums">
            {expectedYear}
          </span>
          <span className="min-w-0">
            <span className="text-primary block text-sm font-medium">
              {title}
            </span>
            <span className="text-secondary block text-xs tabular-nums">
              {headline}
            </span>
            {progress !== null && progress < 1 && (
              <span className="mt-1.5 block">
                <ProgressBar
                  value={progress}
                  ariaLabel={title}
                  variant="info"
                  small
                  inline
                  isOnSunken
                />
              </span>
            )}
          </span>
          <DisclosureChevron open={isOpen} className="text-secondary mt-0.5" />
        </>
      )}
    </OpeningTile>
  );
}
