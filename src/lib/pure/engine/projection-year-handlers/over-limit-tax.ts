/** Income tax on payroll money over a limit: pre-tax or HSA money the plan can't take is paid as
 *  wages, so its tax comes off before the rest is invested. Roth, after-tax and IRA money is
 *  already taxed. */
import { isOverflowTarget } from "../../../config/account-types";
import { roundToCents, safeDivide } from "../../../utils/math";
import { yearTaxRates } from "../bracket-growth";
import { overflowByParent, overflowTotal } from "../overflow-by-parent";
import type { OverflowByParent } from "../overflow-by-parent";
import type { AccumulationSlot } from "../types/routing";
import { taxAloneOn, workMonthsWages } from "./work-pay";
import {
  payrollTaxSkipped,
  wagesBeforePlan,
  workingYearWages,
  type SavedPart,
} from "./working-year-wages";
import { growYearTaxTables } from "./year-tax-tables";
import type {
  PreYearSetup,
  ProjectionContext,
  ProjectionLoopState,
} from "./types";

/** The year's overflow once the income tax on its `untaxed` part is paid, each parent paying its own:
 *  what the year's wages owe with that part in them less without it. The overflow target's slot loses
 *  it too, in place. With no filing status (Simple tax mode) no tax is owed. */
export function overflowAfterTax(
  ctx: ProjectionContext,
  state: ProjectionLoopState,
  setup: PreYearSetup,
  saved: SavedPart & { slots: AccumulationSlot[] },
  overflow: OverflowByParent,
  untaxed: OverflowByParent,
): OverflowByParent {
  const { slots } = saved;
  const over = overflowTotal(untaxed);
  const slot = slots.find((s) => isOverflowTarget(s.category));
  if (over <= 0 || !slot || !ctx.input.filingStatus) return overflow;
  const wages =
    setup.workShare > 0
      ? workMonthsWages(ctx, setup, payrollTaxSkipped(slots)).wages
      : workingYearWages(ctx, setup, saved, wagesBeforePlan(ctx, setup));
  const { year, age } = setup;
  const rates = ctx.input.decumulationDefaults.distributionTaxRates;
  const priced = {
    taxRates: yearTaxRates(rates, year),
    tables: growYearTaxTables(ctx, state, year, age),
  };
  const taxOn = (income: number) =>
    taxAloneOn(ctx, state.balances, priced, Math.max(0, income));
  const rate = safeDivide(taxOn(wages) - taxOn(wages - over), over);
  const taxed = overflowByParent((parent) => untaxed[parent] * rate);
  const kept = roundToCents(slot.employeeContrib - overflowTotal(taxed));
  const share = safeDivide(kept, slot.employeeContrib);
  slot.rothContrib = roundToCents(slot.rothContrib * share);
  slot.traditionalContrib = roundToCents(kept - slot.rothContrib);
  slot.employeeContrib = kept;
  if (slot.portfolioContrib !== undefined)
    slot.portfolioContrib = roundToCents(
      slot.portfolioContrib - taxed.Portfolio,
    );
  return overflowByParent((parent) => overflow[parent] - taxed[parent]);
}
