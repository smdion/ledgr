"use client";

import { FocusLink } from "@/components/ui/focus-link";
import { useId, useState } from "react";
import type { RouterOutputs } from "@/lib/trpc";
import { ProgressBar } from "@/components/ui/card";
import { HelpTip } from "@/components/ui/help-tip";
import { DASHBOARD_TIPS } from "@/lib/config/display-labels/dashboard";
import { RetirementBridge } from "./retirement-bridge";
import {
  formatCurrency,
  formatNumber,
  formatPercent,
} from "@/lib/utils/format";
import { useToday } from "@/lib/hooks/use-today";
import { safeDivide } from "@/lib/utils/math";
import {
  CHECKPOINT_SOURCES,
  FIDELITY_CHECKPOINTS,
  MONEY_GUY_CHECKPOINTS,
  type CheckpointSource,
  type IncomeCheckpoint,
} from "@/lib/config/milestones";
import { growthOfOneDollar } from "@/lib/pure/retirement/growth-of-one-dollar";
import { type MilestoneYear } from "@/lib/pure/advice/milestones/milestones";
import {
  checkpointBalance,
  incomeMultipleTarget,
  unsplitYearsNote,
} from "@/lib/pure/advice/milestones/milestones.shared";

/** A projection with its settings (not the no-people stub). */
type Projection = Extract<
  RouterOutputs["projection"]["computeProjection"],
  { settings: unknown }
>;

const stop = (e: React.SyntheticEvent) => {
  e.preventDefault();
  e.stopPropagation();
};

/** The household's chosen income-multiple table and today's figures for it
 *  (the Milestones engine's current year), plus every account's projection
 *  for Money Guy's liquid-investments measure. */
type ReadinessCheckpoint = {
  source: CheckpointSource;
  now: MilestoneYear;
  allAccountsByYear: { age: number; allAccountsBalance: number }[];
};

/**
 * Savings vs the household's chosen income-multiple targets (Money Guy or
 * Fidelity — Milestones page), now or at a projected age (from the same
 * projection the Retirement card shows).
 */
function Readiness({
  data,
  currentAge,
  checkpoint,
}: {
  data: Projection;
  currentAge: number;
  checkpoint: ReadinessCheckpoint;
}) {
  const [projectedAge, setProjectedAge] = useState<number | null>(null);
  const id = useId();
  const { combinedSalary, settings, result } = data;
  const { source, now } = checkpoint;
  const table =
    source === "moneyGuy" ? MONEY_GUY_CHECKPOINTS : FIDELITY_CHECKPOINTS;
  const currentYear = useToday().getFullYear();
  // The years are picked by the plan's age (the primary person's); the target reads the
  // household's average age that year, as Milestones does.
  const averageAge = now.age + (projectedAge ?? currentAge) - currentAge;
  const projecting = projectedAge !== null && projectedAge > currentAge;
  const yearData = projecting
    ? result.projectionByYear.find((y) => y.age === projectedAge)
    : undefined;
  // Money Guy counts every account plus cash (held flat); Fidelity only the
  // Retirement accounts this card already projects.
  const projectedBalance =
    source === "moneyGuy"
      ? (checkpoint.allAccountsByYear.find((y) => y.age === projectedAge)
          ?.allAccountsBalance ?? 0) + now.cash
      : yearData?.retirementBalance;
  const portfolio = projecting
    ? (projectedBalance ?? 0)
    : checkpointBalance(source, now);
  const salary =
    yearData?.phase === "accumulation"
      ? yearData.projectedSalary
      : projecting
        ? combinedSalary
        : now.grossIncome;
  const maxAge = Math.max(settings.retirementAge, table[table.length - 1]!.age);
  const { label, measures } = CHECKPOINT_SOURCES[source];

  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <label htmlFor={`${id}-projected-age`} className="text-muted text-sm">
          Readiness
          <HelpTip
            text={`${measures[0]!.toUpperCase()}${measures.slice(1)} as a multiple of gross pay, against ${label}'s age targets (${table.map((t) => `${t.multiple}× by ${t.age}`).join(", ")}). The age is your household's average. Change the table on the Milestones page. Pick a future year to see your projected standing.`}
          />
        </label>
        <select
          id={`${id}-projected-age`}
          className="bg-surface-primary text-secondary rounded border px-1.5 py-0.5 text-xs"
          value={projectedAge ?? ""}
          onClick={stop}
          onChange={(e) => {
            stop(e);
            setProjectedAge(e.target.value ? Number(e.target.value) : null);
          }}
        >
          <option value="">Now — {currentYear}</option>
          {Array.from(
            { length: Math.max(0, maxAge - currentAge) },
            (_, i) => currentAge + i + 1,
          ).map((a) => (
            <option key={a} value={a}>
              {currentYear + a - currentAge}
              {a === settings.retirementAge ? " — retirement" : ""}
            </option>
          ))}
        </select>
      </div>
      {portfolio === null ? (
        <p className="mt-1 text-xs text-amber-600">
          Readiness not known.{" "}
          {unsplitYearsNote([now], (y) => checkpointBalance(source, y))}
        </p>
      ) : salary === null ? (
        <p className="mt-1 text-xs text-amber-600">Needs income</p>
      ) : (
        <Standing
          source={source}
          table={table}
          portfolio={portfolio}
          salary={salary}
          averageAge={averageAge}
          projected={projectedAge !== null}
        />
      )}
    </div>
  );
}

/** Savings ÷ pay against the table's target at an age, with each checkpoint. */
function Standing({
  source,
  table,
  portfolio,
  salary,
  averageAge,
  projected,
}: {
  source: CheckpointSource;
  table: readonly IncomeCheckpoint[];
  portfolio: number;
  salary: number;
  averageAge: number;
  projected: boolean;
}) {
  const actual = safeDivide(portfolio, salary, 0);
  const targetMultiple = incomeMultipleTarget(table, averageAge);
  const gap = portfolio - salary * targetMultiple;
  const onTrack = gap >= 0;
  const { label, milestoneId } = CHECKPOINT_SOURCES[source];
  return (
    <>
      <div className="mt-1 flex items-baseline gap-2">
        <FocusLink
          focus={{ topic: "milestone", milestoneId }}
          className={`text-xl font-bold hover:underline ${onTrack ? "text-green-600" : "text-amber-600"}`}
          title={`See the ${label} checkpoints on Milestones`}
        >
          {formatNumber(actual, 1)}x
        </FocusLink>
        <span className="text-muted text-xs">
          {projected ? "projected " : ""}of {formatCurrency(salary)} pay ·{" "}
          {label}
        </span>
      </div>
      <ProgressBar
        value={Math.min(safeDivide(actual, targetMultiple, 0), 1)}
        label={`Target ${formatNumber(targetMultiple, 1)}x at average age ${Math.round(averageAge)} · ${onTrack ? "ahead by" : "gap"} ${formatCurrency(Math.abs(gap))}`}
        variant={onTrack ? "success" : "warning"}
      />
      <div className="mt-2 flex flex-wrap gap-1">
        {table.map((t) => (
          <span
            key={t.age}
            className={`text-caption rounded px-1.5 py-0.5 ${
              averageAge >= t.age && actual >= t.multiple
                ? "bg-green-100 text-green-700"
                : averageAge >= t.age
                  ? "bg-amber-100 text-amber-700"
                  : "bg-surface-elevated text-faint"
            }`}
          >
            {t.age}: {t.multiple}x
          </span>
        ))}
      </div>
    </>
  );
}

/** What a dollar invested now grows to by retirement at the plan's average return; nothing once
 *  retired. */
function Growth({
  data,
  currentAge,
}: {
  data: Projection;
  currentAge: number;
}) {
  const [amount, setAmount] = useState("");
  const currentYear = useToday().getFullYear();
  const retirementAge = data.settings.retirementAge;
  const years = retirementAge - currentAge;
  const avgReturn = data.returnRateSummary.avgAccumulation;
  // Retired, or no growth rate before retirement: nothing to compound.
  if (years <= 0 || avgReturn === null) return null;
  const perDollar = growthOfOneDollar(avgReturn, years);
  const amt = parseFloat(amount) || 0;

  return (
    <div>
      <span className="text-muted text-sm">
        Growth
        <HelpTip
          text={DASHBOARD_TIPS.growth}
          learnMoreHref="/retirement/accumulation-methodology"
        />
      </span>
      <div className="mt-1 flex items-baseline gap-2">
        <span className="text-xl font-bold text-green-600" data-privacy-visible>
          ${formatNumber(perDollar, 2)}
        </span>
        <span className="text-muted text-xs" data-privacy-visible>
          per $1 in {currentYear + years} · {years} yrs at{" "}
          {formatPercent(avgReturn, 1)}
        </span>
      </div>
      {years > 10 && (
        <p className="text-faint text-xs" data-privacy-visible>
          Invested in 10 years: $
          {formatNumber(growthOfOneDollar(avgReturn, years - 10), 2)} per $1
        </p>
      )}
      <div className="mt-1 flex items-center gap-1 text-xs" onClick={stop}>
        <span className="text-muted">$</span>
        <input
          aria-label="Amount invested today"
          type="number"
          placeholder="amount"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          className="bg-surface-primary w-24 rounded border px-1.5 py-0.5"
        />
        {amt > 0 && (
          <span className="text-muted">
            →{" "}
            <span className="font-semibold text-green-600">
              {formatCurrency(amt * perDollar)}
            </span>{" "}
            in {currentYear + years}
          </span>
        )}
      </div>
    </div>
  );
}

/** The Retirement card's benchmarks column: readiness vs age targets, and growth. */
export function RetirementBenchmarks({
  data,
  currentAge,
  checkpoint,
}: {
  data: Projection;
  currentAge: number;
  /** Null until Milestones' figures are in. */
  checkpoint: ReadinessCheckpoint | null;
}) {
  return (
    <div className="space-y-4">
      {checkpoint && (
        <Readiness
          data={data}
          currentAge={currentAge}
          checkpoint={checkpoint}
        />
      )}
      <Growth data={data} currentAge={currentAge} />
      <RetirementBridge
        projection={data.result.projectionByYear}
        people={data.perPersonSettings}
        prices={data.settings}
      />
    </div>
  );
}
