/** The Pub 15-T withholding input for one stored withholding table. */

import {
  W4_LINE_1G,
  type FilingStatusKey,
  type W4FilingStatus,
} from "@/lib/config/filing-status";
import { requireLimit } from "@/lib/pure/tax/tax-limits";
import type { PayrollTaxTerms, TaxBracketInput } from "./paycheck.types";

/** One stored withholding table (a `tax_brackets` row): its year, W-4
 *  status, Step 2(c) box, and thresholds with their rates. */
export type WithholdingTableRow = {
  taxYear: number;
  filingStatus: W4FilingStatus;
  w4Checkbox: boolean;
  brackets: readonly { threshold: number; rate: number }[];
};

/** The year's Social Security and Medicare terms, from its limits. */
export function payrollTaxTerms(
  limits: Parameters<typeof requireLimit>[0],
): PayrollTaxTerms {
  return {
    socialSecurityWageBase: requireLimit(limits, "ss_wage_base"),
    socialSecurityRate: requireLimit(limits, "fica_ss_rate"),
    medicareRate: requireLimit(limits, "fica_medicare_rate"),
    medicareAdditionalRate: requireLimit(limits, "fica_medicare_surtax_rate"),
    medicareAdditionalThreshold: requireLimit(
      limits,
      "fica_medicare_surtax_threshold",
    ),
  };
}

/** Build TaxBracketInput from DB bracket row + the paycheck year's limits. */
export function buildBracketInput(
  bracketRow: WithholdingTableRow,
  limits: Map<string, number>,
): TaxBracketInput {
  const brackets = bracketRow.brackets.map((b, i, arr) => ({
    min: b.threshold,
    max: i < arr.length - 1 ? arr[i + 1]!.threshold : null,
    rate: b.rate,
  }));

  const standardDeduction = requireLimit(
    limits,
    `standard_deduction_${bracketRow.filingStatus.toLowerCase()}`,
  );
  // Pub 15-T Worksheet 1A line 1g, the figure the worksheet prints; a 2(c) table takes none.
  const tableRow: FilingStatusKey = bracketRow.filingStatus;
  const w4Adjustment = bracketRow.w4Checkbox ? 0 : W4_LINE_1G[tableRow];

  return {
    filingStatus: bracketRow.filingStatus,
    w4Checkbox: bracketRow.w4Checkbox,
    brackets,
    w4Adjustment,
    standardDeduction,
    ...payrollTaxTerms(limits),
  };
}
