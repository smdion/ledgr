/** The chat's Projection and Coast FIRE tools: the summary the Retirement
 *  page shows, by calendar year, each figure with its meaning. */
import { z } from "zod/v4";
import { filingStatusLabel } from "@/lib/config/display-labels";
import {
  runningStrategyConfig,
  runningStrategyKey,
} from "@/lib/config/stored-withdrawal-strategy";
import { firstSpendingYear, yearlyRate } from "@/lib/pure/engine";
import { yearOfPlanAge } from "@/lib/pure/household/household-timeline";
import { assessPlan } from "@/lib/pure/retirement/plan-outcome";
import { buildStrategyParams } from "@/lib/pure/retirement/projection-settings";
import { flatDeflator, toTodaysDollars } from "@/lib/pure/simulation/dollars";
import {
  clampInflationRate,
  clampPostRetirementRaise,
} from "@/lib/pure/simulation/inflation-rate";
import { roundToCents } from "@/lib/utils/math";
import { toNumber, toNumberOrNull } from "@/lib/utils/numbers";
import { figure, RATES, STATE_TAX_LEFT_OUT, table } from "./figures";
import { planInput } from "./plan-input";
import { LABEL_LIMIT, untrusted, untrustedAll } from "./privacy";
import { defineTool } from "./registry";
import {
  COAST_MEANINGS as C,
  FAILURE_REASONS,
  PROJECTION_LEFT_OUT,
  RETIREMENT_MEANINGS as M,
  RUN,
  spendingRuleText,
} from "./retirement-meanings";

const COAST_RUN =
  "Coast FIRE at the plan's fixed return rates (not the Simulation). Its figures are from the run where everyone's contributions and employer match stop, so they differ from project_retirement's.";

/** A plan the page can't run yet, and what it needs (a code, or none known). */
function notReady(why: string | undefined) {
  return { ready: false as const, why: why ?? "not_set_up" };
}

export const projectRetirement = defineTool({
  name: "project_retirement",
  description:
    "Call this for any question about the retirement Projection: whether retirement money lasts to the plan's end, when withdrawals start and each person retires, balances then and at the end, year 1's withdrawal and Retirement budget, and the settings behind them. Call it again even when an earlier answer gave a figure. It is the fixed-return Projection only: no Simulation success rate (retirement_simulation has it), no year-by-year rows. Each figure carries its meaning in `means`: use that, not the field name.",
  input: z.strictObject({}),
  procedure: "projection.computeProjection",
  args: (_input, caller) => planInput(caller),
  shape: (out) => {
    if (!out.result) return notReady(out.notConfigured);
    const { result, settings, returnRateSummary, perPersonSettings } = out;
    const years = result.projectionByYear;
    const spends = firstSpendingYear(years);
    const atStart = years.find((y) => y.phase === "decumulation");
    const last = years.at(-1);
    const outcome = assessPlan(result);
    const inflation = clampInflationRate(toNumber(settings.annualInflation));
    // The Retirement page's today's dollars: the plan's rate from its first year.
    const deflator = flatDeflator(
      years[0]?.year ?? settings.retirementYear,
      inflation,
    );
    const dollars = (amount: number, year: number) => ({
      year,
      nominal: amount,
      today: roundToCents(toTodaysDollars(amount, year, deflator)),
    });
    const strategyKey = runningStrategyKey(settings.withdrawalStrategy);
    const strategy = runningStrategyConfig(strategyKey);
    const params = buildStrategyParams(settings)[strategyKey] ?? {};
    const raise = toNumberOrNull(settings.postRetirementInflation);
    const need = result.firstDecumulationYearStatedNeed;
    return {
      ready: true as const,
      run: RUN,
      rates: RATES,
      notIncluded: [...PROJECTION_LEFT_OUT, STATE_TAX_LEFT_OUT],
      holds: figure(outcome.succeeded, M.holds),
      ...(outcome.succeeded
        ? {}
        : {
            failure: {
              year: figure(outcome.failureYear, M.failureYear),
              reason: figure(
                FAILURE_REASONS[outcome.failureReason],
                M.failureReason,
              ),
            },
          }),
      withdrawalsStart: figure(settings.retirementYear, M.withdrawalsStart),
      people: table(
        { retirementYear: M.retirementYear, salaryRaise: M.salaryRaise },
        perPersonSettings.map((p) => ({
          name: untrusted(p.name, LABEL_LIMIT),
          // As householdTimeline's retirementYearByPerson.
          retirementYear: p.birthYear + p.retirementAge,
          salaryRaise: toNumberOrNull(p.salaryAnnualIncrease) ?? "not set",
        })),
      ),
      retirementBalanceAtStart:
        atStart &&
        figure(
          dollars(atStart.retirementBalance, atStart.year),
          M.retirementBalanceAtStart,
        ),
      sustainableWithdrawal:
        spends &&
        figure(
          dollars(result.sustainableWithdrawal, spends.year),
          M.sustainableWithdrawal,
        ),
      retirementBudgetYear1:
        spends && need !== null
          ? figure(
              dollars(
                roundToCents(yearlyRate(need, spends.proRateFraction)),
                spends.year,
              ),
              M.retirementBudgetYear1,
            )
          : undefined,
      retirementBalanceAtEnd:
        last &&
        figure(
          dollars(last.retirementBalance, last.year),
          M.retirementBalanceAtEnd,
        ),
      retirementMoneyRunsOut: figure(
        result.retirementDepletionYear,
        M.runsOutYear,
      ),
      accountsEmptied: table(
        { year: M.accountEmptied },
        result.accountDepletions.map((d) => ({
          category: d.category,
          subType: d.subType,
          year: d.depletionYear,
        })),
      ),
      settings: {
        inflation: figure(inflation, M.inflation),
        // Only a raise strategy reads the raise; elsewhere it is left out.
        ...(strategy.spendingRule.laterYears === "raise"
          ? {
              spendingRaise: figure(
                raise === null
                  ? "follows inflation"
                  : clampPostRetirementRaise(raise),
                M.spendingRaise,
              ),
            }
          : {}),
        returnRateNow: figure(returnRateSummary.currentRate, M.returnNow),
        returnRateInRetirement: figure(
          returnRateSummary.postRetirementRate,
          M.returnAfterStart,
        ),
        withdrawalStrategy: figure(strategy.label, {
          ...M.strategy,
          means: `${M.strategy.means} ${spendingRuleText(strategy.spendingRule)}`,
        }),
        strategySettings: strategy.paramFields.map((field) =>
          figure(params[field.key] ?? null, {
            label: field.label,
            means: field.tooltip ?? field.label,
          }),
        ),
        filingStatus: figure(
          filingStatusLabel(settings.filingStatus),
          settings.filingStatus === "QSS" ? M.filingStatusQss : M.filingStatus,
        ),
      },
      warnings: untrustedAll(result.warnings),
    };
  },
});

export const coastFire = defineTool({
  name: "coast_fire",
  description:
    "Call this for Coast FIRE: whether everyone's contributions can stop now, in a later year, or not at all with the Projection still holding to the plan's end, and the retirement figures in that case, in today's dollars. Fixed returns only, not the Simulation. Each figure carries its meaning in `means`.",
  input: z.strictObject({}),
  procedure: "projection.computeCoastFire",
  args: (_input, caller) => planInput(caller),
  shape: (out) => {
    const notes = untrustedAll(out.notes);
    if (!out.result) {
      const why = "notConfigured" in out ? out.notConfigured : undefined;
      return { ...notReady(why), notes };
    }
    const r = out.result;
    // Retired: nothing is left to stop, so the answer is whether the plan holds.
    if (r.retired)
      return {
        ready: true as const,
        run: COAST_RUN,
        answer:
          r.status === "unreachable"
            ? "Already retired: nothing is left to stop, and the Projection fails."
            : "Already retired: nothing is left to stop, and the Projection holds.",
        notes,
      };
    if (r.status === "unreachable")
      return {
        ready: true as const,
        run: COAST_RUN,
        answer:
          "Not reachable: stopping contributions in any year before retirement leaves the Projection failing.",
        notes,
      };
    const stopYear =
      r.status === "found"
        ? yearOfPlanAge(out.firstYear, r.coastFireAge)
        : out.firstYear.year;
    return {
      ready: true as const,
      run: COAST_RUN,
      answer:
        r.status === "already_coast"
          ? "Already Coast FIRE: everyone could stop contributing now."
          : "Found: everyone could stop contributing in a later year.",
      stopInYear: figure(stopYear, C.stopInYear),
      sustainableWithdrawal: figure(
        r.sustainableWithdrawalToday,
        C.sustainableWithdrawal,
      ),
      spendingAtRetirement: figure(
        r.projectedExpensesAtRetirementToday,
        C.spending,
      ),
      retirementBalanceAtEnd: figure(
        r.endRetirementBalanceToday,
        C.balanceAtEnd,
      ),
      notes,
    };
  },
});
