/** The wealth journey: net worth amounts, growth points and FI. */
import { FIRST_100K, ONE_MILLION } from "@/lib/config/milestones";
import { FI_TARGET_LABELS } from "@/lib/config/display-labels";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import {
  amountMilestone,
  definition,
  expectedNote,
  firstReachedYear,
  growthMilestone,
  projectedFiYear,
  reachedNote,
  result,
} from "@/lib/pure/advice/milestones/milestones.shared";
import type {
  MilestoneInput,
  MilestoneResult,
  MilestoneValue,
  MilestoneYear,
} from "@/lib/pure/advice/milestones/milestones.types";

export function journey(
  input: MilestoneInput,
  now: MilestoneYear,
): MilestoneResult[] {
  const nonLiquid = now.netWorth - now.liquid;
  const out: MilestoneResult[] = [];

  out.push(
    amountMilestone("zero", input, {
      current: now.netWorth,
      target: 0,
      history: (y) => y.netWorth,
      projected: (y) => y.liquid + nonLiquid,
      estimate: true,
    }),
  );
  out.push(
    amountMilestone("first100k", input, {
      current: now.liquid,
      target: FIRST_100K,
      history: (y) => y.liquid,
      projected: (y) => y.liquid,
    }),
  );

  out.push(
    growthMilestone("investmentsSaveHarder", input, now, {
      // Saving includes employer money: Money Guy counts all money saved.
      past: (y) => y.contributions,
      current: input.savings?.savedWithMatch ?? null,
      projected: (y) => y.contributions,
      label: "saved",
      matches: "growth matches what you save",
    }),
  );

  out.push(
    amountMilestone("twoComma", input, {
      current: now.netWorth,
      target: ONE_MILLION,
      history: (y) => y.netWorth,
      projected: (y) => y.liquid + nonLiquid,
      estimate: true,
    }),
  );
  out.push(
    amountMilestone("liquidMillionaire", input, {
      current: now.liquid,
      target: ONE_MILLION,
      history: (y) => y.liquid,
      projected: (y) => y.liquid,
    }),
  );

  // Projected years count salary only: a large bonus can read "on pace" early.
  out.push(
    growthMilestone("moneyWorksHarder", input, now, {
      past: (y) => y.grossIncome,
      current: now.grossIncome,
      projected: (y) => y.salary,
      label: "pay",
      matches: "growth matches your pay",
    }),
  );

  out.push(fi(input, now));
  return out;
}

function fi(input: MilestoneInput, now: MilestoneYear): MilestoneResult {
  const fiTarget = input.fiTarget;
  if (fiTarget === null || now.fiProgress === null || fiTarget <= 0) {
    const status = fiTarget === null ? "covered" : "unknown";
    return result("fi", { status, headline: FI_TARGET_LABELS[status] });
  }
  // FI counts as reached only while today's figure is there; the first year
  // it was reached stays on the timeline either way.
  const reachedYear = firstReachedYear(
    input.years,
    (y) => y.fiProgress !== null && y.fiProgress >= 1,
  );
  const achievements =
    reachedYear !== null
      ? [{ year: reachedYear, label: definition("fi").title }]
      : [];
  const value: MilestoneValue = { kind: "percent", amount: now.fiProgress };
  const headline = `${formatPercent(now.fiProgress)} of ${formatCurrency(fiTarget)}`;
  if (now.fiProgress >= 1) {
    return result("fi", {
      status: "reached",
      value,
      progress: 1,
      headline,
      short: "FI reached",
      reachedYear,
      note:
        reachedYear !== null
          ? reachedNote(reachedYear, input.years, true)
          : null,
      achievements,
    });
  }
  const expected = input.projection
    ? projectedFiYear(
        input.projection.years,
        fiTarget,
        input.projection.inflationRate,
        input.asOfYear,
      )
    : null;
  return result("fi", {
    status: !input.projection ? "unknown" : expected ? "onTrack" : "behind",
    alert: Boolean(input.projection) && !expected,
    value,
    progress: Math.max(0, Math.min(1, now.fiProgress)),
    headline,
    short: !input.projection
      ? `${formatPercent(now.fiProgress)} there`
      : expected
        ? `On pace for ${expected.year}`
        : "Not reached in projection",
    note:
      [
        reachedYear !== null
          ? reachedNote(reachedYear, input.years, false)
          : null,
        expectedNote(expected, input),
      ]
        .filter(Boolean)
        .join(" · ") || null,
    nextStep: `${formatCurrency(Math.max(0, fiTarget - now.liquid))} to go in today's dollars`,
    reachedYear,
    expectedYear: expected?.year ?? null,
    expectedAge: expected?.age ?? null,
    achievements,
  });
}
