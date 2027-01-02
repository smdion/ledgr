/** The wealth journey: net worth amounts, growth points and FI. */
import { FI_TARGET_LABELS } from "@/lib/config/display-labels";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { BALANCE_MILESTONES } from "@/lib/pure/advice/milestones/balance-milestones";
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
      ...BALANCE_MILESTONES.zero,
      projected: (y) => y.liquid + nonLiquid,
      estimate: true,
    }),
  );
  out.push(
    amountMilestone("first100k", input, {
      current: now.liquid,
      ...BALANCE_MILESTONES.first100k,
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
      ...BALANCE_MILESTONES.twoComma,
      projected: (y) => y.liquid + nonLiquid,
      estimate: true,
    }),
  );
  out.push(
    amountMilestone("liquidMillionaire", input, {
      current: now.liquid,
      ...BALANCE_MILESTONES.liquidMillionaire,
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
      ? [
          {
            year: reachedYear,
            label: definition("fi").title,
            isBelowNow: now.fiProgress < 1,
          },
        ]
      : [];
  const value: MilestoneValue = { kind: "percent", amount: now.fiProgress };
  const headline = `${formatPercent(now.fiProgress)} of ${formatCurrency(fiTarget, 0)}`;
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
    ? projectedFiYear(input.projection, fiTarget)
    : null;
  return result("fi", {
    status: !input.projection ? "unknown" : expected ? "onTrack" : "behind",
    alert: Boolean(input.projection) && !expected,
    value,
    progress: Math.max(0, Math.min(1, now.fiProgress)),
    headline,
    // Where it stands today; the note under it says when it is expected.
    short: `${formatPercent(now.fiProgress)} there`,
    note:
      [
        reachedYear !== null
          ? reachedNote(reachedYear, input.years, false)
          : null,
        expectedNote(expected, input),
      ]
        .filter(Boolean)
        .join(" · ") || null,
    nextStep: `${formatCurrency(Math.max(0, fiTarget - now.liquid), 0)} to go in today's dollars`,
    reachedYear,
    expectedYear: expected?.year ?? null,
    expectedAge: expected?.age ?? null,
    achievements,
  });
}
