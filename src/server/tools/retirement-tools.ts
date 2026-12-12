/** The chat's Projection and Coast FIRE tools: the summary the Retirement
 *  page shows, by calendar year, with the assumptions behind it. */
import { z } from "zod/v4";
import { yearOfPlanAge } from "@/lib/pure/household/household-timeline";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import { toNumber, toNumberOrNull } from "@/lib/utils/numbers";
import { untrustedAll } from "./privacy";
import { defineTool } from "./registry";

const NOMINAL =
  "Nominal dollars: each figure is in the dollars of the year it names, not today's dollars.";
const TODAYS = "Today's dollars (deflated by the plan's own inflation).";
const ASSUMPTIONS_NOTE =
  'annualInflation is the plan\'s inflation in every year, before and after retirement. retirementSpendingRaise is not inflation: it is how fast retirement spending grows each year, in dollars, for strategies that raise spending (the Spending raise). "follows inflation" means spending grows with annualInflation.';

/** A plan the page can't run yet, and what it needs (a code, or none known). */
function notReady(why: string | undefined) {
  return { ready: false as const, why: why ?? "not_set_up" };
}

export const projectRetirement = defineTool({
  name: "project_retirement",
  description:
    "The household's retirement Projection at the plan's fixed return rates (not the Simulation): whether it holds to the plan's end and, if not, the year and reason (depleted, penaltyGap, shortfall); retirement money in the retirement year and the last year; the sustainable yearly withdrawal; the assumptions used (one inflation rate for every year, and the Spending raise, which is not inflation); and the engine's warnings. Years, not ages. No year-by-year rows.",
  input: z.strictObject({}),
  procedure: "projection.computeProjection",
  args: () => ({}),
  shape: (out) => {
    if (!out.result) return notReady(out.notConfigured);
    const { result, settings, returnRateSummary } = out;
    const years = result.projectionByYear;
    const retired = years.find((y) => y.phase === "decumulation");
    const last = years.at(-1);
    const outcome = assessPlan(result);
    return {
      ready: true as const,
      units: NOMINAL,
      outcome: outcome.succeeded
        ? { holds: true as const }
        : {
            holds: false as const,
            failureYear: outcome.failureYear,
            reason: outcome.failureReason,
          },
      retirementYear: settings.retirementYear,
      atRetirement: retired && {
        year: retired.year,
        retirementBalance: retired.retirementBalance,
        sustainableWithdrawal: result.sustainableWithdrawal,
        statedNeed: result.firstDecumulationYearStatedNeed,
      },
      atEnd: last && {
        year: last.year,
        retirementBalance: last.retirementBalance,
      },
      retirementMoneyRunsOutYear: result.retirementDepletionYear,
      accountsEmptied: result.accountDepletions.map((d) => ({
        category: d.category,
        subType: d.subType,
        year: d.depletionYear,
      })),
      assumptionsNote: ASSUMPTIONS_NOTE,
      assumptionsUsed: {
        annualInflation: toNumber(settings.annualInflation),
        retirementSpendingRaise:
          toNumberOrNull(settings.postRetirementInflation) ??
          "follows inflation",
        salaryAnnualIncrease: settings.salaryAnnualIncrease,
        returnRateNow: returnRateSummary.currentRate,
        returnRateAfterRetirement: returnRateSummary.postRetirementRate,
        withdrawalRate: toNumber(settings.withdrawalRate),
        withdrawalStrategy: settings.withdrawalStrategy,
        filingStatus: settings.filingStatus,
      },
      warnings: untrustedAll(result.warnings),
    };
  },
});

export const coastFire = defineTool({
  name: "coast_fire",
  description:
    "Coast FIRE at the plan's fixed return rates (not the Simulation): whether contributions can stop now, later, or not at all with the plan still funded to its end, and the retirement figures in that case, in today's dollars. A later stop is given as the calendar year contributions stop.",
  input: z.strictObject({}),
  procedure: "projection.computeCoastFire",
  args: () => ({}),
  shape: (out) => {
    const notes = untrustedAll(out.notes);
    if (!out.result) {
      const why = "notConfigured" in out ? out.notConfigured : undefined;
      return { ...notReady(why), notes };
    }
    const r = out.result;
    if (r.status === "unreachable")
      return {
        ready: true as const,
        answer: r.retired ? "retiredPlanFails" : "notReachable",
        notes,
      };
    return {
      ready: true as const,
      answer: r.status === "already_coast" ? "alreadyCoast" : "found",
      stopInYear:
        r.status === "found"
          ? yearOfPlanAge(out.firstYear, r.coastFireAge)
          : null,
      units: TODAYS,
      sustainableWithdrawalAtRetirement: r.sustainableWithdrawalToday,
      spendingAtRetirement: r.projectedExpensesAtRetirementToday,
      retirementBalanceAtEnd: r.endRetirementBalanceToday,
      notes,
    };
  },
});
