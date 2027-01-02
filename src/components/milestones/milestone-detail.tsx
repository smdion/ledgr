"use client";

import { useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { PublishedSource } from "@/components/growth/published-source";
import { FocusLink } from "@/components/ui/focus-link";
import { useScrollToFocus } from "@/components/ui/focus-target";
import { FOCUS_HOMES } from "@/lib/config/focus-topics";
import { useFocusMatch, useFocusReveal } from "@/lib/hooks/use-focus";
import {
  MILESTONE_GROUPS,
  MILESTONE_SOURCE_LABELS,
} from "@/lib/config/milestones";
import { budgetFitNote } from "@/lib/config/display-labels/savings";
import { formatDate, maskAmountsInText } from "@/lib/utils/format";
import type { MilestoneResult } from "@/lib/pure/advice/milestones/milestones.types";

/** What the page adds to a milestone's own result. */
export type MilestoneExtras = {
  /** The day it was first reached, when recorded; `isNew` marks it. */
  firstReached?: { date: string; isNew: boolean } | null;
  /** Extra controls in the open detail (e.g. remove a custom goal). */
  extra?: ReactNode;
  /** Extra detail (e.g. the savings-rate breakdown). */
  detail?: ReactNode;
};

/** The open state of a milestone's row or tile: a link to the milestone opens it and scrolls to
 *  it. */
export function useMilestoneReveal<E extends HTMLElement>(id: string) {
  const isThis = (ids: { milestoneId: string }) => ids.milestoneId === id;
  const [open, setOpen] = useFocusReveal("milestone", isThis);
  const linked = useFocusMatch("milestone");
  const ref = useRef<E>(null);
  useScrollToFocus(ref, linked !== null && isThis(linked));
  return { ref, open, toggle: () => setOpen(!open) };
}

/** When a milestone was or will be met. */
const milestoneWhen = ({ status, note, expectedYear }: MilestoneResult) =>
  status !== "reached" && note === null && expectedYear
    ? `Expected ${expectedYear}`
    : note;

/** An opened milestone: how it's figured and what gets you there sooner. */
export function MilestoneDetail({
  result,
  firstReached,
  extra,
  detail,
  className = "",
}: {
  result: MilestoneResult;
  className?: string;
} & MilestoneExtras) {
  const pathname = usePathname();
  const topic = MILESTONE_GROUPS.find((g) => g.key === result.group)?.title;
  return (
    <div className={`text-secondary space-y-1.5 text-xs ${className}`}>
      <p>
        {[milestoneWhen(result), MILESTONE_SOURCE_LABELS[result.source], topic]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <p>{result.rule}</p>
      {firstReached && (
        <p>First reached {formatDate(firstReached.date, "medium")}</p>
      )}
      {detail}
      {result.adaptedNote && <p>{result.adaptedNote}</p>}
      {result.publishedSource && (
        <PublishedSource source={result.publishedSource} />
      )}
      {result.nextStep && (
        <p>
          <span className="text-primary font-medium">Next step: </span>
          {result.nextStepFocus ? (
            <FocusLink
              focus={result.nextStepFocus}
              className="text-blue-600 hover:underline"
            >
              {result.nextStep}
            </FocusLink>
          ) : (
            result.nextStep
          )}
        </p>
      )}
      {result.budgetFit && (
        <p>{maskAmountsInText(budgetFitNote(result.budgetFit))}</p>
      )}
      <div className="flex items-center gap-3">
        {FOCUS_HOMES[result.focus.topic].route !== pathname && (
          <FocusLink
            focus={result.focus}
            className="text-blue-600 hover:underline"
          >
            Go there →
          </FocusLink>
        )}
        {extra}
      </div>
    </div>
  );
}

/** Marks a milestone reached a short while ago. */
export function NewPill() {
  return (
    <span className="text-caption ml-1.5 rounded-full bg-purple-100 px-1.5 py-0.5 font-medium text-purple-700">
      New
    </span>
  );
}
