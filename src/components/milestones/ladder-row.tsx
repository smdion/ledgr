"use client";

import { Check, Circle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import {
  DisclosureButton,
  DisclosureChevron,
} from "@/components/ui/disclosure-button";
import {
  MilestoneDetail,
  useMilestoneReveal,
  type MilestoneExtras,
} from "@/components/milestones/milestone-detail";
import type { MilestoneResult } from "@/lib/pure/advice/milestones/milestones.types";
import { STATUS_COLORS } from "@/lib/utils/colors";

/** Done or not, as an icon and in words for a screen reader. */
export function MetIcon({ isMet }: { isMet: boolean }) {
  const Icon = isMet ? Check : Circle;
  return (
    <>
      <Icon
        aria-hidden
        className={`mt-0.5 h-4 w-4 shrink-0 ${isMet ? STATUS_COLORS.green.text : "text-secondary"}`}
      />
      <span className="sr-only">{isMet ? "Done:" : "Open:"} </span>
    </>
  );
}

type LadderRowProps = {
  /** "Step 1" or "Level 1". */
  label: string;
  name: string;
  /** Its figure, on the right; under the name on a phone. */
  figure: string;
  isMet: boolean;
  /** The pill of the one row that is current; null on the others. */
  current: { text: string; color: "green" | "blue" } | null;
};

const rowClass = (isCurrent: boolean) =>
  `flex w-full items-start gap-2.5 rounded px-2 py-1.5 text-left ${isCurrent ? "bg-surface-sunken" : ""}`;

function LadderLine({ label, name, figure, isMet, current }: LadderRowProps) {
  return (
    <>
      <MetIcon isMet={isMet} />
      <span className="text-secondary mt-0.5 w-13 shrink-0 text-xs">
        {label}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-x-3 sm:flex-row sm:items-baseline sm:justify-between">
        <span className="text-primary text-sm font-medium">
          {name}
          {current && (
            <Badge
              color={current.color}
              size="sm"
              shape="pill"
              case="normal"
              className="ml-2"
            >
              {current.text}
            </Badge>
          )}
        </span>
        <span
          className={`text-xs tabular-nums sm:text-right ${isMet ? STATUS_COLORS.green.text : "text-secondary"}`}
        >
          {figure}
        </span>
      </span>
    </>
  );
}

/** One level of a ladder: where it stands, on one line. */
export function LadderRow(props: LadderRowProps) {
  return (
    <li
      aria-current={props.current ? "step" : undefined}
      className={rowClass(props.current !== null)}
    >
      <LadderLine {...props} />
    </li>
  );
}

/** One step of a ladder that opens into its milestone's detail. */
export function OpeningLadderRow({
  result,
  extras,
  ...line
}: LadderRowProps & {
  result: MilestoneResult;
  extras: MilestoneExtras;
}) {
  const { ref, open, toggle } = useMilestoneReveal<HTMLLIElement>(result.id);
  return (
    <li
      ref={ref}
      aria-current={line.current ? "step" : undefined}
      className={`rounded ${open ? "bg-surface-sunken" : ""}`}
    >
      <DisclosureButton
        open={open}
        onToggle={toggle}
        chevron="none"
        className={`${rowClass(line.current !== null)} hover:bg-surface-sunken`}
      >
        <LadderLine {...line} />
        <DisclosureChevron open={open} className="text-secondary mt-0.5" />
      </DisclosureButton>
      {open && (
        <MilestoneDetail
          result={result}
          className="pt-1 pr-2 pb-3 pl-8.5"
          {...extras}
        />
      )}
    </li>
  );
}
