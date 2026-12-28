/** One year's IRS-limit cap passes on the specs: their money as configured (`capSpecMoney`) and
 *  what the limits leave after money already in (`capAfterHeld`). */
import type { ContributionSpec } from "./types/contribution-spec";
import type { ProjectionInput } from "./types/projection-result";
import type { AccountCategory } from "../../config/account-types";
import { roundToCents } from "../../utils/math";
import {
  getAccountTypeConfig,
  isPreTaxTreatment,
  isHsaTreatment,
} from "../../config/account-types";
import { parseReturnFilingStatus } from "../../config/filing-status";
import {
  capContributionsByLimitGroup,
  type CappedContribution,
} from "../contributions/contribution-caps";
import type {
  CapContext,
  CapRow,
} from "../contributions/contribution-caps.types";
import { limitHolder } from "../contributions/joint-caps";
import { iraDeductionOf, type IraDeductionOn } from "../tax/ira-deduction";

/** What the IRS-limit caps run on for one projected year. */
export type YearCapInput = {
  /** Limits already grown to the year; taxYear = the year (Dec-31 ages). */
  ctx: Omit<CapContext, "people">;
  people: ProjectionInput["irsLimitCaps"]["people"];
  /** The year's employer money per category — the same dollars the engine
   *  credits; each spec holds its weight of it against the limit (its
   *  `employerShare`, in year 0 by its share of the year: partYearMatchShares). */
  employerMatch: Record<AccountCategory, number>;
  employerWeight?: (spec: ContributionSpec) => number | undefined;
  /** Each earner's projected pay for the year (bounds an IRA and a job's plan); null when the
   *  input names no one's. */
  wagesByPerson: ReadonlyMap<number, number> | null;
};

export type CappedSpecs = {
  /** Per spec, in spec order. */
  capped: CappedContribution[];
  groupLimits: Map<string, number>;
};

/** The tracked account a spec pays into, if any. */
const trackedAccountOf = ({ account }: ContributionSpec) =>
  account.kind === "performance" ? account.performanceAccountId : null;

/** Whose room each spec counts against (limitHolder), in spec order. */
export const specHolders = (specs: readonly ContributionSpec[]) =>
  specs.map((spec, id) =>
    limitHolder({
      id,
      personId: spec.personId ?? null,
      performanceAccountId: trackedAccountOf(spec),
    }),
  );

/** Whether income tax skips a spec's money: pre-tax and HSA payroll money, which W-2 wages leave out. */
export const skipsIncomeTax = ({ category, taxTreatment }: ContributionSpec) =>
  getAccountTypeConfig(category).isPayrollDeductible &&
  (isPreTaxTreatment(taxTreatment) || isHsaTreatment(taxTreatment));

/** A spec's share of the year's employer money. */
const employerMoneyOf = (spec: ContributionSpec, year: YearCapInput) =>
  (year.employerWeight?.(spec) ?? spec.employerShare ?? 0) *
  year.employerMatch[spec.category];

/** The year's Traditional IRA deduction (iraDeductionOf) on each spec's money: `money` in spec
 *  order, a whole tax year's, within the limits. */
export const yearIraDeduction = (
  specs: readonly ContributionSpec[],
  money: readonly number[],
  year: YearCapInput,
): IraDeductionOn =>
  iraDeductionOf(
    specs.map((spec, i) => ({
      personId: spec.personId ?? null,
      accountType: spec.category,
      preTax: isPreTaxTreatment(spec.taxTreatment),
      leftOutOfWages: skipsIncomeTax(spec),
      employee: money[i]!,
      employer: employerMoneyOf(spec, year),
    })),
    {
      ...year.ctx,
      filingStatus: parseReturnFilingStatus(year.ctx.filingStatus),
      people: year.people,
    },
  );

/** A spec's cap-pass row with `money` of employee money and its share of the year's employer money. */
const capRowOf = (
  spec: ContributionSpec,
  id: number,
  money: number,
  year: YearCapInput,
): CapRow => ({
  id,
  personId: spec.personId ?? null,
  account: trackedAccountOf(spec),
  accountType: spec.category,
  hsaCoverageType: spec.hsaCoverageType ?? null,
  employeeAnnual: roundToCents(money),
  employerAnnual: employerMoneyOf(spec, year),
  reducesCompensation: skipsIncomeTax(spec),
});

const capContext = (year: YearCapInput): CapContext => ({
  ...year.ctx,
  people: year.people.map((p) => ({
    ...p,
    wages: year.wagesByPerson?.get(p.id) ?? null,
  })),
});

/** A spec's employer plan with its job's pay in the year: its share of the person's; null (only the
 *  415(c) dollar limit holds) when either isn't known. */
function planOf(
  { employer, personId }: ContributionSpec,
  { wagesByPerson }: YearCapInput,
): Pick<CapRow, "employer"> {
  if (!employer) return {};
  const { jobId, payShare } = employer;
  const wages = personId == null ? undefined : wagesByPerson?.get(personId);
  const known = wages !== undefined && payShare !== undefined;
  return { employer: { key: jobId, pay: known ? wages * payShare : null } };
}

/** Cap one year's specs at their yearly money as configured (`money`, in spec order), each job's
 *  plan at its annual-additions limit too (415(c)). */
export function capSpecMoney(
  specs: readonly ContributionSpec[],
  money: readonly number[],
  year: YearCapInput,
): CappedSpecs {
  const rows = specs.map((spec, i) => ({
    ...capRowOf(spec, i, money[i]!, year),
    ...planOf(spec, year),
  }));
  const { byRow, groupLimits } = capContributionsByLimitGroup(
    rows,
    capContext(year),
  );
  return { capped: rows.map((r) => byRow.get(r.id)!), groupLimits };
}

/**
 * The part of each spec's `wanted` money (in spec order) the year's IRS limits leave after the
 * money already in (`held`, with the year's employer money): one cap pass. Held money is never cut
 * for the money wanted on top of it. No 415(c) step: `held` has passed one, `wanted` hasn't.
 */
export function capAfterHeld(
  specs: readonly ContributionSpec[],
  held: readonly number[],
  wanted: readonly number[],
  year: YearCapInput,
): number[] {
  const rows = specs.flatMap((spec, i) => {
    // A spec's two rows are one account, tracked or not (no tracked id is below 0).
    const account = trackedAccountOf(spec) ?? -1 - i;
    const row = (id: number, money: number) => ({
      ...capRowOf(spec, id, money, year),
      account,
    });
    return [
      { ...row(2 * i, held[i]!), alreadyIn: true as const },
      { ...row(2 * i + 1, wanted[i]!), employerAnnual: 0 },
    ];
  });
  const { byRow } = capContributionsByLimitGroup(rows, capContext(year));
  return specs.map((_, i) => byRow.get(2 * i + 1)!.cappedAnnual);
}
