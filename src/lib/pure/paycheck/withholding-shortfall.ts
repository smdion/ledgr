/** Whether the year's jobs withhold enough federal income tax for the return. */
import { ESTIMATED_TAX_OWED_THRESHOLD } from "@/lib/config/estimated-tax";
import { formatCurrency } from "@/lib/utils/format";
import { roundToCents } from "@/lib/utils/math";

/** The note for a year that withholds at least `ESTIMATED_TAX_OWED_THRESHOLD` less income tax
 *  than it owes; null when it doesn't. Both amounts are income tax on the same pay. */
export function withholdingShortfallNote(
  withheld: number,
  owed: number,
): string | null {
  const short = roundToCents(owed - withheld);
  if (short < ESTIMATED_TAX_OWED_THRESHOLD) return null;
  const about = (amount: number) => `about ${formatCurrency(amount, 0)}`;
  return `Federal withholding: at today's pay and W-4 settings, your jobs withhold ${about(withheld)} of income tax this year. Before any tax credits, ${about(owed)} is owed, so you are ${about(short)} short. A new Form W-4 raises the withholding on later checks. Add an amount in Step 4(c), or use Step 2 for two jobs or a working spouse.`;
}
