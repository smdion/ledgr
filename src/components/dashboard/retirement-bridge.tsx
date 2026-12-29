"use client";

import { FocusLink } from "@/components/ui/focus-link";
import { HelpTip } from "@/components/ui/help-tip";
import { BRIDGE_SOURCE_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { EARLY_ACCESS_NOT_COVERED } from "@/lib/config/eligibility-labels";
import {
  retirementBridge,
  type BridgeYear,
  type RetirementBridge as Bridge,
} from "@/lib/pure/retirement/retirement-bridge";
import type { EngineYearProjection } from "@/lib/pure/engine/types/index";
import { runDeflator, type PlanPrices } from "@/lib/pure/simulation/dollars";
import { compactCurrency, formatCurrency } from "@/lib/utils/format";
import { planYear, type PlanPerson } from "@/lib/utils/plan-year";

/** Below this age at retirement, the bridge question applies. */
const BRIDGE_RELEVANT_BEFORE_AGE = 60;

const LABEL = "Early-retirement bridge";
/** The verdict is the link to where it's shown in detail. */
const HEADLINE = "text-xl font-bold hover:underline";
const WHAT_IT_IS =
  "Retiring before 59½: some retirement accounts stay locked (10% penalty to draw) until they open. Ledgr draws open money first and locked money last.";
const HOW_JUDGED =
  "Covered: each year's spending after Social Security is paid from money you can reach without the penalty. Covered with a penalty: open money runs out and locked money pays the rest. Both are read from your retirement projection at fixed assumed returns (no bad markets), in today's dollars, as the nest egg is.";

/** What helps, for the first reason a year fell short. */
const SHORT_FIX: Record<NonNullable<BridgeYear["cause"]>, string> = {
  portfolioExcluded:
    "Portfolio savings sit outside retirement accounts — count them toward retirement to use them here.",
  outOfMoney:
    "Not enough retirement money to draw, locked money included: retire later, save more or spend less.",
};

const CHIP = {
  short: "bg-red-100 text-red-700",
  penalty: "bg-amber-100 text-amber-700",
  covered: "bg-green-100 text-green-700",
};
const chipOf = (y: BridgeYear) =>
  y.short ? CHIP.short : y.penalty > 0 ? CHIP.penalty : CHIP.covered;

const list = (items: string[]) => items.join(" · ");

/** The help tip carries the detail; the card stays a quick read. */
function detailLines(
  b: Extract<Bridge, { status: "bridge" }>,
  people: readonly PlanPerson[],
): string[] {
  const lines = [WHAT_IT_IS, HOW_JUDGED];
  if (b.sources.length > 0)
    lines.push(
      `Reachable in ${b.firstYear}: ${list(b.sources.map((s) => `${BRIDGE_SOURCE_LABELS[s.kind]} ${compactCurrency(s.amount)}`))}`,
    );
  if (b.hsa > 0)
    lines.push(
      `Not counted: HSA ${compactCurrency(b.hsa)} (medical only through the year of 65)`,
    );
  if (b.unlocks.length > 0)
    lines.push(
      `Opens: ${list(b.unlocks.map((u) => `${u.name} in ${planYear(u.year, people).label}`))}`,
    );
  const notes = [
    b.sources.some((s) => s.kind === "workplacePlan") &&
      "Rule of 55 needs you to leave that employer in or after the year you turn 55.",
    b.strategyCut > 0 &&
      `Your spending strategy spends ${compactCurrency(b.strategyCut)} less than your Retirement budget, summed over the bridge years it spends below it.`,
    b.penaltyCost > 0 &&
      `Includes ${compactCurrency(b.penaltyCost)} of early-withdrawal penalties.`,
    (b.penaltyCost > 0 || b.conversionsDuring) &&
      `Not covered: ${EARLY_ACCESS_NOT_COVERED}`,
    b.rothBasisUncertain &&
      "A Roth basis record is out of date — Roth may be understated.",
    b.unownedAccounts.length > 0 &&
      `No owner on ${b.unownedAccounts.join(", ")} — set one so its age rules apply.`,
  ].filter((n): n is string => typeof n === "string");
  return [...lines, ...notes.map((n) => `Note: ${n}`)];
}

/**
 * The bridge to penalty-free money: can the first retirement years be paid
 * for while some retirement money is still locked by early-withdrawal
 * rules? Read from the fixed-return projection (lib/pure/retirement/retirement-bridge).
 */
export function RetirementBridge({
  projection,
  people,
  prices,
}: {
  projection: readonly EngineYearProjection[];
  /** Whose ages an opening year names. */
  people: readonly PlanPerson[];
  /** The run's start and inflation, for today's dollars. */
  prices: PlanPrices;
}) {
  const b = retirementBridge(projection, runDeflator(prices));
  if (b.status === "unknown") return null;
  if (b.status === "nothingLocked")
    return b.age < BRIDGE_RELEVANT_BEFORE_AGE ? (
      <div>
        <span className="text-muted text-sm">
          {LABEL}
          <HelpTip text={WHAT_IT_IS} />
        </span>
        <div className="mt-1 flex items-baseline gap-2">
          <FocusLink
            focus={{ topic: "earlyAccess" }}
            className={`${HEADLINE} text-green-600`}
            title="See reachable vs locked money at retirement"
          >
            Not needed
          </FocusLink>
          <span className="text-muted text-xs">
            nothing locked when retirement starts in {b.year}
          </span>
        </div>
      </div>
    ) : null;

  const shortYears = b.years.filter((y) => y.short);
  const range = `${b.firstYear}${b.lastYear > b.firstYear ? `–${b.lastYear}` : ""}`;
  const firstCause = shortYears.find((y) => y.cause)?.cause;

  return (
    <div>
      <span className="text-muted text-sm">
        {LABEL}
        <HelpTip lines={detailLines(b, people)} maxWidth={340} />
      </span>
      <div className="mt-1 flex items-baseline gap-2">
        {shortYears[0] ? (
          <FocusLink
            focus={{ topic: "projectionYear", year: shortYears[0].year }}
            className={`${HEADLINE} text-red-600`}
            title={`See ${shortYears[0].year} in the retirement projection`}
          >
            Short
          </FocusLink>
        ) : (
          <FocusLink
            focus={{ topic: "earlyAccess" }}
            className={`${HEADLINE} ${b.penaltyCost > 0 ? "text-amber-600" : "text-green-600"}`}
            title="See reachable vs locked money at retirement"
          >
            {b.penaltyCost > 0 ? "Covered with a penalty" : "Covered"}
          </FocusLink>
        )}
        <span className="text-muted text-xs">
          {shortYears.length
            ? `${shortYears.length} of ${b.years.length} yr${b.years.length === 1 ? "" : "s"} · ${range}`
            : `${range} · while some retirement money is locked`}
        </span>
      </div>
      {shortYears.length > 0 && firstCause ? (
        <p className="text-faint text-xs">{SHORT_FIX[firstCause]}</p>
      ) : b.penaltyCost > 0 ? (
        <p className="text-faint text-xs">
          Open money runs out: locked money pays the rest, with{" "}
          {compactCurrency(b.penaltyCost)} of penalties
        </p>
      ) : (
        b.cushion && (
          <p className="text-faint text-xs">
            Tightest: {b.cushion.year}, {compactCurrency(b.cushion.amount)} to
            spare
          </p>
        )
      )}
      <div className="mt-2 flex flex-wrap gap-1" aria-label="Bridge years">
        {b.years.map((y) => (
          <span
            key={y.year}
            title={`${y.year}: ${formatCurrency(y.covered, 0)} of ${formatCurrency(y.need, 0)} covered${y.ssIncome > 0 ? ` (after ${formatCurrency(y.ssIncome, 0)} Social Security)` : ""}${y.penalty > 0 ? `, with a ${formatCurrency(y.penalty, 0)} penalty` : ""}, in today's dollars`}
            className={`text-caption rounded px-1.5 py-0.5 ${chipOf(y)}`}
          >
            {y.year}
          </span>
        ))}
      </div>
    </div>
  );
}
