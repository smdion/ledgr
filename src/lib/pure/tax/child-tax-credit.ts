/**
 * The child tax credit (IRC 24): an amount for each child under 17 at the end of the year, less
 * $50 for each $1,000 of income over the return's line. The credit for other dependents and the
 * part paid back past the tax owed aren't covered (`PLAN_EXCLUSIONS`).
 */
import {
  jointTable,
  type ReturnFilingStatus,
} from "@/lib/config/filing-status";
import { CHILD_CREDIT_PHASEOUT_START_KEY } from "@/lib/config/tax-params";
import { reachesAgeRule } from "@/lib/pure/household/age";
import { requireLimit } from "@/lib/pure/tax/tax-limits";
import { roundToCents } from "@/lib/utils/math";

/** The birth years of the children who count in `year`: born by its end and under 17 then
 *  (IRC 24(c)(1)). */
export function childrenUnder17(
  birthYears: readonly number[],
  year: number,
): number[] {
  return birthYears.filter(
    (born) => born <= year && !reachesAgeRule(born, "childCreditEnds", year),
  );
}

/** A return's child tax credit on its AGI, before the tax owed caps it. */
export type ChildTaxCreditOn = (agi: number) => number;

/** `year`'s credit for a return with these children, from that year's limits. */
export function childTaxCreditOf(
  birthYears: readonly number[],
  {
    year,
    filingStatus,
    limits,
  }: {
    year: number;
    filingStatus: ReturnFilingStatus;
    limits: Record<string, number>;
  },
): ChildTaxCreditOn {
  const children = childrenUnder17(birthYears, year).length;
  if (children === 0) return () => 0;
  const full = children * requireLimit(limits, "child_tax_credit_per_child");
  const start = requireLimit(
    limits,
    jointTable(CHILD_CREDIT_PHASEOUT_START_KEY, filingStatus),
  );
  const perThousand = requireLimit(
    limits,
    "child_tax_credit_phaseout_per_1000",
  );
  return (agi) => {
    // "For each $1,000 (or fraction thereof)": a dollar over the line takes a whole step.
    const over = Math.max(0, roundToCents(agi) - start);
    return Math.max(0, full - Math.ceil(over / 1000) * perThousand);
  };
}
