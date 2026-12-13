/** The chat's Projection tool: the summary the Retirement
 *  page shows, by calendar year, each figure with its meaning. */
import { z } from "zod/v4";
import { filingStatusLabel } from "@/lib/config/display-labels";
import {
  runningStrategyConfig,
  runningStrategyKey,
} from "@/lib/config/stored-withdrawal-strategy";
import { firstSpendingYear, yearlyRate } from "@/lib/pure/engine";
import { buildStrategyParams } from "@/lib/pure/retirement/projection-settings";
import { flatDeflator, toTodaysDollars } from "@/lib/pure/simulation/dollars";
import {
  clampInflationRate,
  clampPostRetirementRaise,
} from "@/lib/pure/simulation/inflation-rate";
import { roundToCents } from "@/lib/utils/math";
import { toNumber, toNumberOrNull } from "@/lib/utils/numbers";
import { planYear } from "@/lib/utils/plan-year";
import {
  notReady,
  PROJECTION_LEFT_OUT,
  RETIREMENT_MEANINGS as M,
  RUN,
  spendingRuleText,
} from "@/server/readings/meanings/retirement-projection";
import {
  figure,
  planYearFigure,
  RATES,
  STATE_TAX_LEFT_OUT,
  table,
} from "./figures";
import { planInput } from "./plan-input";
import { LABEL_LIMIT, NOTE_LIMIT, untrusted, untrustedAll } from "./privacy";
import { defineTool } from "./registry";

export const projectRetirement = defineTool({
  name: "project_retirement",
  description:
    "Call this for any question about the retirement Projection: when withdrawals start and each person retires, balances then and at the end, year 1's Retirement budget, and the settings behind them (retirement_withdrawal has the withdrawal). Call it again even when an earlier answer gave a figure. It is the fixed-return Projection only: no verdict, whether it holds or Simulation success rate (retirement_verdict has them), no single year's figures (year_detail has them). Each figure carries its meaning in `means`: use that, not the field name.",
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
      withdrawalsStart: planYearFigure(
        planYear(settings.retirementYear, perPersonSettings),
        M.withdrawalsStart,
      ),
      people: table(
        { retirementYear: M.retirementYear, salaryRaise: M.salaryRaise },
        perPersonSettings.map((p) => {
          // As householdTimeline's retirementYearByPerson.
          const retires = planYear(
            p.birthYear + p.retirementAge,
            perPersonSettings,
          );
          return {
            name: untrusted(p.name, LABEL_LIMIT),
            retirementYear: retires.year,
            written: untrusted(retires.label, NOTE_LIMIT),
            salaryRaise: toNumberOrNull(p.salaryAnnualIncrease) ?? "not set",
          };
        }),
      ),
      retirementBalanceAtStart:
        atStart &&
        figure(
          dollars(atStart.retirementBalance, atStart.year),
          M.retirementBalanceAtStart,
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
