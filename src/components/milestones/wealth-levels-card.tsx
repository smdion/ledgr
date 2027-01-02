"use client";

import { useState } from "react";
import { Check, Circle } from "lucide-react";
import { Card, ProgressBar } from "@/components/ui/card";
import { DisclosureButton } from "@/components/ui/disclosure-button";
import { WEALTH_LEVELS } from "@/lib/config/milestones";
import type {
  MilestoneInput,
  MilestoneResult,
} from "@/lib/pure/advice/milestones/milestones";
import { wealthLevels } from "@/lib/pure/advice/milestones/wealth-levels";
import {
  earlyGapWords,
  levelCell,
  levelHeadline,
  nextLevelWords,
  FOO_STEPS,
  STEP_STATE_LABELS,
  stepCell,
  stepsHeadline,
  WEALTH_LEVELS_SOURCE,
} from "@/lib/pure/advice/milestones/wealth-level-words";
import { STATUS_COLORS } from "@/lib/utils/colors";

/** The ring on the level reached, and on the step where the next dollar goes. */
const CURRENT_RING = {
  level: "border-green-600 ring-1 ring-green-600",
  step: "border-blue-500 ring-1 ring-blue-500",
};

/** A level or a step: green once met. On a phone its figure sits beside its name. */
function Tile({
  kind,
  isMet,
  isCurrent,
  label,
  name,
  figure,
}: {
  kind: keyof typeof CURRENT_RING;
  isMet: boolean;
  isCurrent: boolean;
  label?: string;
  name: string;
  figure: string;
}) {
  return (
    <li
      aria-current={isCurrent ? "step" : undefined}
      className={`grid min-w-0 grid-cols-[9.5rem_minmax(0,1fr)] items-baseline gap-2 rounded border px-3 py-2 text-xs sm:block ${
        isMet
          ? `${STATUS_COLORS.green.bg} ${STATUS_COLORS.green.text}`
          : "bg-surface-sunken text-secondary"
      } ${isCurrent ? CURRENT_RING[kind] : "border-transparent"}`}
    >
      <span>
        {label && <span className="block">{label}</span>}
        <strong className="text-primary block text-sm font-semibold">
          {name}
        </strong>
      </span>
      <span>{figure}</span>
    </li>
  );
}

const HALF_HEADING = "text-secondary text-sm font-semibold";

/** Money Guy's five levels of wealth and the way to the next one, then the nine FOO steps. They
 *  stand apart: a step is a habit today, a level is what has built up. */
export function WealthLevelsCard({
  input,
  results,
}: {
  input: MilestoneInput;
  results: MilestoneResult[];
}) {
  const [showsDone, setShowsDone] = useState(false);
  const levels = wealthLevels(input, results);
  if (!levels) return null;
  const facts = { input, results, levels };
  const next = nextLevelWords(facts);
  const gap = earlyGapWords(facts);
  const { done, nextDollar } = stepsHeadline(facts);
  const steps = FOO_STEPS.map((step) => ({ step, ...stepCell(step, facts) }));
  return (
    <Card title="Levels of Wealth and the Order of Operations">
      <h4 className={HALF_HEADING}>Your level: what you&apos;ve built up</h4>
      <p className="text-primary mt-1 mb-4 text-2xl font-semibold">
        {levelHeadline(facts)}
      </p>

      <ol aria-label="Levels" className="grid gap-1.5 sm:grid-cols-5">
        {WEALTH_LEVELS.map(({ level, name }) => {
          const cell = levelCell(level, facts);
          return (
            <Tile
              key={level}
              kind="level"
              isMet={cell.met}
              isCurrent={cell.isHere}
              name={`${level}. ${name}`}
              figure={cell.text}
            />
          );
        })}
      </ol>

      <div className="mt-4 mb-5">
        {next ? (
          <>
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-0.5 text-sm">
              <span className="text-primary font-semibold">{next.title}</span>
              {next.toGo && (
                <span className="text-secondary tabular-nums">{next.toGo}</span>
              )}
            </div>
            {next.progress !== null && (
              <div className="mt-2">
                <ProgressBar
                  value={next.progress}
                  ariaLabel={next.title}
                  bare
                />
              </div>
            )}
            <ul
              aria-label={next.title}
              className="text-secondary mt-2 space-y-1 text-sm"
            >
              {next.needs.map(({ met, text }) => (
                <li key={text} className="flex gap-2">
                  {met ? (
                    <Check
                      aria-hidden
                      className={`mt-0.5 h-4 w-4 shrink-0 ${STATUS_COLORS.green.text}`}
                    />
                  ) : (
                    <Circle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
                  )}
                  <span>
                    <span className="sr-only">
                      {STEP_STATE_LABELS[met ? "done" : "open"]}:{" "}
                    </span>
                    {text}
                  </span>
                </li>
              ))}
            </ul>
            {next.closing && (
              <p className="text-secondary mt-2 text-sm">{next.closing}</p>
            )}
          </>
        ) : (
          <p className="text-muted text-xs">
            You&apos;ve reached the last level.
          </p>
        )}
      </div>

      <div className="border-surface-divider mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 border-t pt-4">
        <h4 className={HALF_HEADING}>
          Order of Operations: where your next dollar goes
        </h4>
        <span className="text-secondary text-sm">{done}</span>
        {nextDollar && (
          <span className="text-secondary text-sm">{nextDollar}</span>
        )}
        {steps.some((step) => step.state === "done") && (
          <DisclosureButton
            open={showsDone}
            onToggle={() => setShowsDone(!showsDone)}
            className="text-caption text-blue-600 hover:underline sm:ml-auto"
          >
            {showsDone
              ? "Hide done steps"
              : `Show all ${FOO_STEPS.length} steps`}
          </DisclosureButton>
        )}
      </div>

      {gap && (
        <p
          className={`mb-4 rounded px-3 py-2.5 text-sm ${STATUS_COLORS.amber.bg} ${STATUS_COLORS.amber.text}`}
        >
          {gap}
        </p>
      )}

      {/* All nine on one row only where the longest name fits: by the card's own width, which the
          sidebar changes. */}
      <div className="@container">
        <ol
          aria-label="Steps"
          className="grid gap-1.5 sm:grid-cols-3 @min-[92rem]:grid-cols-9"
        >
          {steps
            .filter(({ state }) => showsDone || state !== "done")
            .map(({ step, state, isCurrent, title, text }) => (
              <Tile
                key={step}
                kind="step"
                isMet={state === "done"}
                isCurrent={isCurrent}
                label={`Step ${step} · ${STEP_STATE_LABELS[state]}`}
                name={title}
                figure={text}
              />
            ))}
        </ol>
      </div>

      <p className="text-muted mt-3.5 text-xs">{WEALTH_LEVELS_SOURCE}</p>
    </Card>
  );
}
