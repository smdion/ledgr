/** The decumulation year: runDecumulationYear calls its stages in order. */
import { socialSecurityForYear } from "../social-security-income";
import { retirementBrokerageBasisRatio } from "../brokerage-basis";
import { yearTaxRates } from "../bracket-growth";
import { sumBy } from "../../../utils/math";
import { decumulationYearConfig } from "./helpers";
import { computeWithdrawalEligibility } from "@/lib/pure/accounts/eligibility";
import type {
  DecumulationSetup,
  DecumulationYear,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";
import { yearRmds } from "./year-rmds";
import { reinvestYearSurplus, settleYearTax } from "./tax-settlement";
import { fundingShortfallForYear } from "./funding-shortfall";
import { takeYearDraw } from "./draw-flow";
import { yearDrawNeed } from "./expense-need";
import { growYearTaxTables } from "./year-tax-tables";
import { decumulationPortfolioContributions } from "./portfolio-contributions";
import { retiredGoalDraws } from "./retired-goal-draws";
import { settleIrmaaCharge, yearStartIrmaaCharge } from "./irmaa-charge";
import { creditWorkMonths, yearIncomeBesideDraw } from "./year-start";
import { ownIrmaaTaxYear } from "./whole-tax-year";
import { closeDecumulationYear } from "./year-end";
import { decumulationYearRow } from "./decumulation-row";

/** One decumulation year, its stages in today's order; each stage's file
 *  names its decision (UD-04 in rmd-step.ts and tax-year-settlement.ts,
 *  UD-08 in tax-year-settlement.ts). Pushes the row to state.projectionByYear. */
export function runDecumulationYear(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  yearIndex: number,
  startSetup: DecumulationSetup,
): void {
  // The work months credit first (UD-02); every step reads the balances after them.
  const worked = creditWorkMonths(ctx, state, startSetup);
  const { age, year } = worked.setup;
  const { input, indAccounts, indKey } = ctx;
  const { balances, indBalance, indBasis, brokBasis } = state;
  const { decumulationDefaults } = input;

  const config = decumulationYearConfig(ctx, year);

  // Each account's penalty-free/locked split this year, computed once for both routeForMode sites
  // (the solver's estimate and the real draw), from the running Roth basis the UI shows.
  const eligibility = ctx.holdsRealAccount
    ? computeWithdrawalEligibility({
        year,
        indAccounts,
        indBalance,
        indKey,
        indBasis,
      })
    : undefined;

  // Social Security reduces the need (each person's from their claim month); a
  // retired year 0 is paid its share; a split year, each earner their own retired months.
  const { ssIncome, ssIncomeByPerson } = socialSecurityForYear(
    input,
    year,
    ctx.inflation.growth(year - input.asOfDate.getFullYear()),
    worked.setup,
  );
  const rmds = yearRmds(ctx, state, worked.setup);
  const { owed, ...floor } = rmds;
  const taxRates = yearTaxRates(
    decumulationDefaults.distributionTaxRates,
    year,
  );
  const tables = growYearTaxTables(ctx, state, year, age);
  // The Portfolio parts' RMD is taken next: every later step reads the balances after it.
  const start = { ...worked, taxRates, tables, ssIncome };
  const { setup, pay } = yearIncomeBesideDraw(ctx, state, start, rmds);

  // The retirement draws' basis ratio: the Retirement brokerages' own (start of year).
  const retirementBasisRatio = retirementBrokerageBasisRatio(
    indAccounts,
    indKey,
    indBalance,
    brokBasis,
  );

  // Retirement money only (PreYearSetup.retirementBalance): Portfolio-parented Traditional money
  // is never withdrawn for spending, so it can't be part of the estimate.
  const retirementPreTax =
    balances.preTax - sumBy(Object.values(setup.nonRetirement.trad), (v) => v);
  const estTraditionalPortion =
    setup.retirementBalance > 0
      ? Math.max(0, retirementPreTax) / setup.retirementBalance
      : 0;

  const thisYear: DecumulationYear = {
    year,
    age,
    setup,
    config,
    eligibility,
    taxRates,
    tables,
    ssIncome,
    retirementBasisRatio,
    ssIncomeByPerson,
    estTraditionalPortion,
    priorYearEndTradBalance: state.priorYearEndTradBalance,
  };
  const startIrmaa = yearStartIrmaaCharge(ctx, state, thisYear);
  const need = yearDrawNeed(ctx, state, thisYear, {
    irmaa: startIrmaa,
    pay,
    ...floor,
  });
  const drawnFlow = { need, ...takeYearDraw(ctx, state, thisYear, need, rmds) };
  const taxed = settleYearTax(ctx, state, thisYear, drawnFlow);
  const flow = { ...drawnFlow, ...taxed };
  const goals = retiredGoalDraws(ctx, state, thisYear, flow);
  const ownYear = () => ownIrmaaTaxYear(ctx, thisYear, flow, goals.gains);
  const irmaa = startIrmaa ?? settleIrmaaCharge(ctx, thisYear, ownYear());
  flow.route.routeWarnings.push(...irmaa.warnings);
  const shortfall = fundingShortfallForYear(state, thisYear, flow, { irmaa });
  const settle = reinvestYearSurplus(ctx, state, thisYear, flow, shortfall);
  const contributions = decumulationPortfolioContributions(ctx, state, {
    yearIndex,
    setup,
    workPart: worked.workPart,
  });
  const yearFlow = { ...flow, contributions, saving: worked.saving };
  const closed = closeDecumulationYear(ctx, state, thisYear, yearFlow);

  state.projectionByYear.push({
    ...decumulationYearRow(ctx, state, thisYear, yearFlow, {
      owed,
      settle,
      shortfall,
      irmaa,
      closed,
    }),
    ...goals.onRow,
  });
}
