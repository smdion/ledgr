// What "→ Fund" on Budget asks before a budget item becomes a fund: every line that goes
// and what the fund gets for it, in this Budget Profile and in the others.
import { formatCurrency } from "@/lib/utils/format";

export const CONVERT_TO_FUND_LABEL = "Convert to sinking fund";

/** Another Budget Profile that has the same line. */
export interface OtherProfileLine {
  profileName: string;
  /** What the fund gets a month there. */
  monthly: number;
  removed: boolean;
}

/** What the conversion does besides this budget's own line. */
export interface FundConversion {
  others: readonly OtherProfileLine[];
  /** What the Retirement budget loses a year; $0 when it loses no line. */
  retirementLoss: number;
}

export function convertToFundQuestion(
  name: string,
  { others, retirementLoss }: FundConversion,
): string {
  const removed = others
    .filter((o) => o.removed)
    .map((o) => `${o.profileName} (${formatCurrency(o.monthly)} a month)`);
  const kept = others.filter((o) => !o.removed).map((o) => o.profileName);
  const question = [
    `Convert "${name}" to a sinking fund? The budget item is removed, and the fund gets its monthly amount.`,
  ];
  if (removed.length > 0)
    question.push(
      `The same item is also removed from these Budget profiles, and the fund gets each one's own amount there: ${removed.join(", ")}.`,
    );
  if (kept.length > 0)
    question.push(
      `It stays in these Budget profiles, where it is linked to a contribution, a loan or another budget category, and the fund gets $0 there: ${kept.join(", ")}.`,
    );
  if (retirementLoss > 0)
    question.push(
      `This lowers your Retirement budget by ${formatCurrency(retirementLoss)} a year, because a fund isn't counted as retirement spending.`,
    );
  return question.join(" ");
}
