/** The projection engine's public API: code outside `lib/pure/engine` imports
 *  values from here, and types and input schemas from `./types` (module map:
 *  ARCHITECTURE.md). `@public`: documented in DESIGN.md, kept for knip. */
export { calculateProjection } from "./projection";
export {
  firstSpendingYear,
  spendingYears,
} from "@/lib/pure/retirement/spending-years";
export { isWorkingYear } from "./projection-year-handlers/year-phase";
export { firstYearLimitsStatus } from "./projection-year-handlers/year-return";
export { retiredShareOfYear } from "./projection-year-handlers/stated-need";
export {
  type PayInput,
  todaysPayByYear,
} from "./projection-year-handlers/at-work";
export type { YearPay } from "./types/year-pay";
export { planYearSaving } from "./plan-year-saving";
export { openingParts, syntheticOpeningParts } from "./opening-parts";
export { specOwners } from "./opening-state";
export { conversionOff } from "./conversion-room";
export { contributionGrowth } from "./contribution-projection";
export { resolveDecumulationConfig } from "./override-resolution";
export { growingBudget, loanPaymentsDue } from "./expense-endings";
export { retirementSpendingGrowth } from "./inflation-path";

export {
  estimateEffectiveTaxRate,
  incomeCapForMarginalRate,
  /** @public */ computeTaxableSS,
} from "./tax-estimation";
export { taxTableYears, yearTaxRates } from "./bracket-growth";

export {
  /** @public */ walkDiscretionaryDraw,
} from "./withdrawal-cost-ranking";
export type { /** @public */ DrawSegment } from "./withdrawal-cost-ranking";
export type {
  WithdrawalSourceKind,
  /** @public */ DrawState,
} from "./draw-position";

export { gapUnmetNeedMaterial } from "./gap-year-draw";
export { moneyGone, stillDue } from "./projection-year-handlers/year-funding";
