"use client";

import { Card, ProgressBar } from "@/components/ui/card";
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
  STEP_STATE_LABELS,
  stepCell,
  WEALTH_LEVELS_SOURCE,
  type StepState,
} from "@/lib/pure/advice/milestones/wealth-level-words";
import { STATUS_COLORS } from "@/lib/utils/colors";

const STEP_STATE_COLOR: Record<StepState, string> = {
  done: STATUS_COLORS.green.text,
  open: STATUS_COLORS.amber.text,
  underWay: STATUS_COLORS.blue.text,
  notNow: "text-muted",
};

/** Money Guy's five levels of wealth, the way to the next one, and the nine FOO steps under the
 *  level each leads to. */
export function WealthLevelsCard({
  input,
  results,
}: {
  input: MilestoneInput;
  results: MilestoneResult[];
}) {
  const levels = wealthLevels(input, results);
  if (!levels) return null;
  const facts = { input, results, levels };
  const headline = levelHeadline(facts);
  const next = nextLevelWords(facts);
  const gap = earlyGapWords(facts);
  return (
    <Card title="Levels of Wealth and the Order of Operations">
      <div className="mb-4 flex flex-wrap items-baseline gap-x-7 gap-y-1.5">
        <span className="text-primary text-2xl font-semibold">
          {headline.title}
        </span>
        <span className="text-secondary text-sm">{headline.nextDollar}</span>
      </div>

      <ol aria-label="Levels" className="grid gap-1.5 sm:grid-cols-5">
        {WEALTH_LEVELS.map(({ level, name }) => {
          const cell = levelCell(level, facts);
          return (
            <li
              key={level}
              aria-current={cell.isHere ? "step" : undefined}
              className={`grid grid-cols-[8.5em_minmax(0,1fr)] items-baseline gap-2 rounded border px-3 py-2 text-xs sm:block ${
                cell.met
                  ? `${STATUS_COLORS.green.bg} ${STATUS_COLORS.green.text}`
                  : "bg-surface-sunken text-muted"
              } ${
                cell.isHere
                  ? "border-green-600 ring-1 ring-green-600"
                  : "border-transparent"
              }`}
            >
              <strong className="text-primary block text-sm font-semibold">
                {level}. {name}
              </strong>
              <span>{cell.text}</span>
            </li>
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
            <p className="text-muted mt-1.5 text-xs">{next.how}</p>
          </>
        ) : (
          <p className="text-muted text-xs">
            You&apos;ve reached the last level.
          </p>
        )}
      </div>

      {gap && (
        <p
          className={`mb-4 rounded px-3 py-2.5 text-sm ${STATUS_COLORS.amber.bg} ${STATUS_COLORS.amber.text}`}
        >
          {gap}
        </p>
      )}

      {/* Each group as wide as its steps, from the widths where nine fit across. */}
      <div className="grid gap-3.5 xl:grid-cols-[4fr_1fr_2fr_2fr]">
        {WEALTH_LEVELS.filter(({ steps }) => steps.length > 0).map(
          ({ level, steps }) => {
            const cells = steps.map((step) => ({
              step,
              ...stepCell(step, facts),
            }));
            return (
              <section key={level} className="flex min-w-0 flex-col">
                <h4
                  className={`text-secondary mb-1.5 border-t-[3px] pt-2 text-xs font-semibold ${
                    cells.some((c) => c.isCurrent)
                      ? "border-blue-500"
                      : "border-default"
                  }`}
                >
                  The way to level {level}
                </h4>
                <ol className="grid flex-1 gap-1.5 sm:auto-cols-fr sm:grid-flow-col">
                  {cells.map((c) => (
                    <li
                      key={c.step}
                      aria-current={c.isCurrent ? "step" : undefined}
                      className={`min-w-0 rounded border px-2 py-1.5 text-xs ${
                        c.isCurrent
                          ? "bg-surface-sunken border-blue-500 ring-1 ring-blue-500"
                          : "border-default"
                      }`}
                    >
                      <span className={STEP_STATE_COLOR[c.state]}>
                        Step {c.step} · {STEP_STATE_LABELS[c.state]}
                      </span>
                      <span className="text-primary my-0.5 block font-semibold break-words">
                        {c.title}
                      </span>
                      <span className={STEP_STATE_COLOR[c.state]}>
                        {c.text}
                      </span>
                    </li>
                  ))}
                </ol>
              </section>
            );
          },
        )}
      </div>

      <p className="text-muted mt-3.5 text-xs">{WEALTH_LEVELS_SOURCE}</p>
    </Card>
  );
}
