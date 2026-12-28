/** The Traditional IRA deduction (IRC 219): a year's contributions off its income, each person's
 *  limit reduced by income when they or their spouse have a plan at work (219(g)). */
import {
  isDeductionIncomeLimited,
  isEmployerPlanType,
  type AccountCategory,
} from "@/lib/config/account-types";
import {
  returnSpouses,
  type ReturnFilingStatus,
  type SpouseLink,
} from "@/lib/config/filing-status";
import {
  iraDeductionPhaseoutKeys,
  rothIraPhaseoutKeys,
} from "@/lib/config/tax-params";
import {
  phaseOutRange,
  reducedIraLimit,
} from "@/lib/pure/contributions/ira-phase-out";
import { irsLimitOrNull } from "@/lib/pure/contributions/irs-limits";
import { ageInYear } from "@/lib/utils/date";
import { roundToCents, sumBy } from "@/lib/utils/math";

/** One contribution account's money in the tax year, within the IRS limits. */
export type IraDeductionRow = {
  personId: number | null;
  accountType: AccountCategory;
  /** Traditional money, not Roth. */
  preTax: boolean;
  /** Whether the wages already leave this money out (it went in through payroll). */
  leftOutOfWages: boolean;
  employee: number;
  employer: number;
};

type IraDeductionReturn = {
  taxYear: number;
  /** null: not known, so nothing is deducted. */
  filingStatus: ReturnFilingStatus | null;
  limits: Readonly<Record<string, number>>;
  people: readonly (SpouseLink & { birthYear: number | null })[];
};

/** The deduction at an income figured before it (219(g)(3)(A)(ii)). */
export type IraDeductionOn = (income: number) => number;

/** The year's phase-out for a person: their own status's range when money goes into a plan at their
 *  work this year; the spouse range when only their spouse's does; "none" when neither's does. */
function phaseOutKeysFor(
  status: ReturnFilingStatus,
  covered: boolean,
  spouseCovered: boolean,
): { start: string; end: string } | "none" {
  if (covered) return iraDeductionPhaseoutKeys(status);
  // 219(g)(7) and 408A(c)(3)(B)(ii) set the spouse's range and the joint Roth IRA's alike: from
  // $150,000, indexed the same way, $10,000 wide. The tax data holds it once.
  return spouseCovered ? rothIraPhaseoutKeys("MFJ") : "none";
}

/** The return's deduction as a function of its income. A person whose limit or range the tax data
 *  doesn't hold deducts nothing, never the whole contribution. */
export function iraDeductionOf(
  rows: readonly IraDeductionRow[],
  { taxYear, filingStatus: status, limits, people }: IraDeductionReturn,
): IraDeductionOn {
  if (!status) return () => 0;
  const covered = new Set(
    rows
      .filter(
        (r) => isEmployerPlanType(r.accountType) && r.employee + r.employer > 0,
      )
      .map((r) => r.personId),
  );
  const spouses = returnSpouses(status, people);
  const parts = people.flatMap(({ id, birthYear }) => {
    const own = rows.filter(
      (r) =>
        r.personId === id &&
        isDeductionIncomeLimited(r.accountType) &&
        r.preTax &&
        !r.leftOutOfWages,
    );
    const contributed = sumBy(own, (r) => r.employee);
    if (contributed <= 0 || birthYear === null) return [];
    const limit = irsLimitOrNull(
      own[0]!.accountType,
      ageInYear(birthYear, taxYear),
      null,
      { ...limits },
    );
    if (limit === null) return [];
    const keys = phaseOutKeysFor(
      status,
      covered.has(id),
      spouses.includes(id) && spouses.some((s) => s !== id && covered.has(s)),
    );
    if (keys === "none") return [() => Math.min(contributed, limit)];
    const range = phaseOutRange(limits, keys);
    if (!range) return [];
    return [
      (income: number) =>
        Math.min(contributed, reducedIraLimit(income, range, limit)),
    ];
  });
  return (income) => roundToCents(sumBy(parts, (part) => part(income)));
}
