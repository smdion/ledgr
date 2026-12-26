/** The tax-settlement stage: the year's tax priced, its draws settled, its
 *  conversion, then the year re-priced, in today's order (UD-04, UD-08). */
import {
  pricedYearParts,
  settleYearDraws,
  yearRothConversion,
  type DecumulationFlow,
} from "./tax-year-settlement";
import { priceYearTax } from "./draw-flow";
import {
  conversionTaxOnTop,
  repriceConversionYear,
} from "./conversion-year-reprice";
import { settle as settleAt } from "./settle";
import {
  reinvestExcess,
  socialSecurityOwners,
  takeBackCredit,
  type reinvestRmdExcess,
} from "../balance-deduction";
import { roundToCents } from "../../../utils/math";
import type {
  DecumulationYear,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";

/** The year's tax settled from its routed draws (tax-year-settlement.ts),
 *  then re-priced after the conversion (conversion-year-reprice.ts). */
export function settleYearTax(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  thisYear: DecumulationYear,
  flow: Pick<DecumulationFlow, "need" | "route" | "rmd" | "drawn">,
) {
  const { need, rmd } = flow;
  const priced = priceYearTax(ctx, state, thisYear, flow);
  const parts = pricedYearParts(state, { need, rmd, priced });

  const settled = { ...flow, priced, parts };
  const settle = settleYearDraws(ctx, state, thisYear, settled);
  settleAt(ctx, state, "decumulation.draws");
  // The conversion's whole tax terms, read before its tax sale moves the brokerage.
  const onTop = conversionTaxOnTop(ctx, state, thisYear, settled);
  const conversion = yearRothConversion(ctx, state, thisYear, settled, onTop);
  settleAt(ctx, state, "decumulation.conversion");
  const repriced = repriceConversionYear(ctx, thisYear, {
    rmd,
    priced,
    parts,
    conversion,
  });
  return { priced, parts, settle, conversion, repriced };
}

/** The year's excess settled once its charges are final: a charge read from the year's own MAGI
 *  is taken from the RMD money reinvested before the conversion, part by part, as much as its tax
 *  sale left (`takeBackCredit`), then from Social Security's part, the rest reinvested. */
export function reinvestYearSurplus(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  thisYear: Pick<DecumulationYear, "ssIncomeByPerson">,
  flow: { settle: ReturnType<typeof reinvestRmdExcess> },
  { irmaaPayment }: { irmaaPayment: { paidFromExcess: number } },
) {
  const settled = flow.settle;
  const parts = [ctx.indAccounts, state.indBalance, ctx.indKey] as const;
  const charge = irmaaPayment.paidFromExcess;
  const fromRmd = takeBackCredit(
    charge,
    settled.rmdCredit,
    state.indBalance,
    state.brokBasis,
  );
  const socialSecurity = reinvestExcess(
    Math.max(0, settled.socialSecurity - (charge - fromRmd)),
    ...parts,
    state.brokBasis,
    socialSecurityOwners(thisYear.ssIncomeByPerson, ctx.primaryPersonId),
  );
  settleAt(ctx, state, "decumulation.surplus");
  return {
    rmdExcessAmount: roundToCents(settled.rmd - fromRmd),
    reinvested: {
      rmd: roundToCents(settled.rmdReinvested - fromRmd),
      socialSecurity,
    },
  };
}
