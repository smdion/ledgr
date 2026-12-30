/** The year's tables calculateHouseholdTax reads, for a return's filing status. */
import type { FilingStatusKey } from "@/lib/config/filing-status";
import { payrollTaxTerms } from "@/lib/pure/paycheck/withholding";
import type { RateTableRow } from "@/lib/pure/tax/rate-tables";
import type { ReturnTaxTables } from "@/lib/pure/tax/tax";
import { requireLimit } from "@/lib/pure/tax/tax-limits";

/** `brackets` is the status's rate table (`rateTableFor`); the rest comes from the year's limits. */
export function returnTaxTables(
  brackets: readonly RateTableRow[],
  status: FilingStatusKey,
  limits: Parameters<typeof requireLimit>[0],
): ReturnTaxTables {
  return {
    brackets,
    standardDeduction: requireLimit(
      limits,
      `standard_deduction_${status.toLowerCase()}`,
    ),
    ...payrollTaxTerms(limits),
  };
}
