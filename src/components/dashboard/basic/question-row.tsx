"use client";

import Link from "next/link";
import {
  Check,
  CircleDashed,
  Minus,
  TriangleAlert,
  Wallet,
} from "lucide-react";
import { QueryBoundary } from "@/components/ui/query-boundary";
import {
  BASIC_QUESTIONS,
  type BasicQuestionId,
} from "@/lib/config/display-labels/basic-dashboard";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { STATUS_COLORS } from "@/lib/utils/colors";
import type { AnswerState } from "./use-basic-answers";

/** One question, its answer, what is behind it, and where it goes: on one line from `lg`, and
 *  under each other on a narrower screen. */
const ROW =
  "border-strong grid grid-cols-[1rem_minmax(0,1fr)_auto] items-start gap-x-2.5 border-t px-1 py-2.5 text-left lg:grid-cols-[1rem_17rem_14rem_minmax(0,1fr)_auto] lg:items-center lg:gap-x-3";
const LINK_ROW = `${ROW} hover:bg-surface-sunken transition-colors`;
/** The answer's and the note's places together, for a row with no note. */
const WIDE = "col-start-2 lg:col-span-2 lg:col-start-3";
const ICON = "mt-0.5 h-4 w-4 shrink-0 lg:mt-0";

const LIGHTS = {
  green: {
    Icon: Check,
    color: STATUS_COLORS.green.text,
    says: "On track: ",
  },
  yellow: {
    Icon: TriangleAlert,
    color: STATUS_COLORS.amber.text,
    says: "Needs attention: ",
  },
  red: {
    Icon: TriangleAlert,
    color: STATUS_COLORS.red.text,
    says: "Needs action: ",
  },
  // A fact, not a verdict.
  gray: { Icon: Minus, color: "text-muted", says: null },
} as const;

function GoTo({ label }: { label: string }) {
  return (
    <div className="text-caption col-start-3 row-start-1 whitespace-nowrap text-blue-600 lg:col-start-5">
      {label} →
    </div>
  );
}

export function QuestionRow({
  id,
  state,
}: {
  id: BasicQuestionId;
  state: AnswerState;
}) {
  const canEdit = isAdmin(useUser());
  const { question, page } = BASIC_QUESTIONS[id];

  if (state.kind === "pending")
    return (
      <div className={ROW}>
        <CircleDashed aria-hidden="true" className={`text-faint ${ICON}`} />
        <div className="text-secondary text-sm">{question}</div>
        <div className={WIDE}>
          <QueryBoundary
            query={state.query}
            what="this answer"
            fallback={
              <div className="bg-surface-strong h-7 w-32 animate-pulse rounded" />
            }
          />
        </div>
      </div>
    );

  if (state.kind === "needs") {
    // Only an admin can add it; anyone else gets the page.
    const to = (canEdit && state.fix) || page;
    return (
      <Link href={to.href} className={LINK_ROW}>
        <CircleDashed aria-hidden="true" className={`text-faint ${ICON}`} />
        <div className="text-secondary text-sm">{question}</div>
        <div className={`text-muted text-sm ${WIDE}`}>{state.needs}</div>
        <GoTo label={to.label} />
      </Link>
    );
  }

  const light = LIGHTS[state.light];
  const Icon = id === "takeHome" ? Wallet : light.Icon;
  return (
    <Link href={state.href ?? page.href} className={LINK_ROW}>
      <Icon aria-hidden="true" className={`${light.color} ${ICON}`} />
      <div className="text-secondary text-sm">
        {light.says && <span className="sr-only">{light.says}</span>}
        {question}
      </div>
      <div
        className={`text-primary text-lg font-semibold tabular-nums ${state.notes.length > 0 ? "col-start-2 lg:col-start-3" : WIDE}`}
      >
        {state.answer}
      </div>
      {state.notes.length > 0 && (
        <div className="text-muted col-start-2 text-xs lg:col-start-4">
          {state.notes.join(" · ")}
        </div>
      )}
      <GoTo label={page.label} />
    </Link>
  );
}
