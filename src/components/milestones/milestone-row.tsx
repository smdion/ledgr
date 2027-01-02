"use client";

import { Check, CircleDashed, TrendingUp, TriangleAlert } from "lucide-react";
import { ProgressBar } from "@/components/ui/card";
import {
  DisclosureButton,
  DisclosureChevron,
} from "@/components/ui/disclosure-button";
import {
  MilestoneDetail,
  NewPill,
  useMilestoneReveal,
  type MilestoneExtras,
} from "@/components/milestones/milestone-detail";
import { MILESTONE_STATUS_LABELS } from "@/lib/config/display-labels";
import { STATUS_COLORS } from "@/lib/utils/colors";
import type {
  MilestoneResult,
  MilestoneStatus,
} from "@/lib/pure/advice/milestones/milestones.types";

const REACHED_STYLE = {
  Icon: Check,
  icon: STATUS_COLORS.green.text,
  chip: `${STATUS_COLORS.green.bg} ${STATUS_COLORS.green.text}`,
  bar: "success",
} as const;
const STATUS_STYLE = {
  reached: REACHED_STYLE,
  covered: REACHED_STYLE,
  onTrack: {
    Icon: TrendingUp,
    icon: STATUS_COLORS.blue.text,
    chip: `${STATUS_COLORS.blue.bg} ${STATUS_COLORS.blue.text}`,
    bar: "info",
  },
  behind: {
    Icon: TriangleAlert,
    icon: STATUS_COLORS.amber.text,
    chip: `${STATUS_COLORS.amber.bg} ${STATUS_COLORS.amber.text}`,
    bar: "warning",
  },
  unknown: {
    Icon: CircleDashed,
    icon: "text-secondary",
    chip: "bg-surface-elevated text-secondary",
    bar: "default",
  },
} as const satisfies Record<MilestoneStatus, unknown>;

export function StatusIcon({
  status,
  className = "",
}: {
  status: MilestoneStatus;
  className?: string;
}) {
  const { Icon, icon } = STATUS_STYLE[status];
  return (
    <Icon aria-hidden className={`h-4 w-4 shrink-0 ${icon} ${className}`} />
  );
}

/** The statuses said in words: the icon alone carries the others. */
const WORDED: readonly MilestoneStatus[] = ["behind", "covered"];

/** One milestone: a compact line that opens into how it's figured and what gets you there
 *  sooner. */
export function MilestoneRow({
  result,
  extras,
}: {
  result: MilestoneResult;
  extras: MilestoneExtras;
}) {
  const { ref, open, toggle } = useMilestoneReveal<HTMLLIElement>(result.id);
  const { status, title, headline, progress } = result;
  const { chip, bar } = STATUS_STYLE[status];
  const showsBar = progress !== null && progress < 1 && status !== "reached";
  return (
    <li ref={ref} className={`rounded ${open ? "bg-surface-sunken" : ""}`}>
      <DisclosureButton
        open={open}
        onToggle={toggle}
        chevron="none"
        className="hover:bg-surface-sunken grid w-full grid-cols-[1rem_minmax(0,1fr)_auto_1rem] items-start gap-x-2.5 rounded px-2 py-1.5"
      >
        <StatusIcon status={status} className="mt-0.5" />
        <span className="min-w-0">
          <span className="text-primary block text-sm font-medium">
            {title}
            {extras.firstReached?.isNew && <NewPill />}
          </span>
          <span className="text-secondary block text-xs tabular-nums">
            {headline}
          </span>
          {showsBar && (
            <span className="mt-1 block max-w-xs">
              <ProgressBar
                value={progress}
                ariaLabel={title}
                variant={bar}
                small
                inline
                isOnSunken
              />
            </span>
          )}
        </span>
        <span className="mt-0.5">
          {WORDED.includes(status) && (
            <span
              className={`text-caption rounded-full px-1.5 py-0.5 font-medium whitespace-nowrap ${chip}`}
            >
              {MILESTONE_STATUS_LABELS[status]}
            </span>
          )}
        </span>
        <DisclosureChevron open={open} className="text-secondary mt-0.5" />
      </DisclosureButton>
      {open && (
        <MilestoneDetail
          result={result}
          className="pr-2 pb-3 pl-8.5"
          {...extras}
        />
      )}
    </li>
  );
}
