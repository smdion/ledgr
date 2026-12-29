/** The IRS-limit cap pass: a row keeps `contributionValue` and gains `cappedValue` (what every figure reads) and `cap`. */
import {
  type CapPassed,
  capContributionsByLimitGroup,
} from "./contribution-caps";
import { keptShare } from "./kept-share";
import {
  isPreTaxTreatment,
  isHsaTreatment,
  getLimitGroup,
} from "@/lib/config/account-types";
import { isPaidThroughPayroll } from "@/lib/pure/paycheck/bonus";
import { sumBy } from "@/lib/utils/math";
import { jobEnded, jobPay } from "./annual-additions";
import type { ContributionRow } from "./contribution-rows";
import {
  type CapPassPerson,
  type RowChecks,
  rowAmountsOverChecks,
} from "./this-year-amounts";
import { matchWithCuts, rowYearMoney } from "./year-money";
import { rowRooms } from "./row-room";

export type CappedRowFields = CapPassed;

export type CapPassContext = RowChecks & {
  people: readonly CapPassPerson[];
  limits: Record<string, number>;
  filingStatus: string;
  taxYear: number;
};

/** What the pass needs from the household, the same for every row set in a request (this tax
 *  year) whichever profile's pay applies; CapRequestHousehold adds its date (capForRequest). */
export type CapPassHousehold = Omit<CapPassContext, keyof RowChecks>;
export type CapRequestHousehold = CapPassHousehold & { asOf: Date };

/** The fields of an effective row the pass reads (DB, profile, sandbox, engine rows). */
export type CapPassRow = {
  id: number;
  personId: number | null;
  jobId: number | null;
  performanceAccountId: number | null;
  accountType: string;
  subType?: string | null;
  label?: string | null;
  parentCategory?: string | null;
  contributionMethod: ContributionRow["contributionMethod"] | null;
  contributionValue: string | number | null;
  taxTreatment: string | null;
  employerMatchType: ContributionRow["employerMatchType"];
  employerMatchValue: string | number | null;
  employerMatchRate?: string | number | null;
  employerMaxMatchPct: string | number | null;
  isPayrollDeducted?: boolean | null;
  fromBonus?: boolean;
  hsaCoverageType?: string | null;
  ownership: ContributionRow["ownership"];
};

/** The aggregate's row shape, from a pass row: its absent fields defaulted, amounts as stored. */
const asContributionRow = (c: CapPassRow): ContributionRow => ({
  ...c,
  accountType: c.accountType as ContributionRow["accountType"],
  subType: c.subType ?? null,
  label: c.label ?? null,
  parentCategory: c.parentCategory ?? "",
  contributionMethod: c.contributionMethod ?? "percent_of_salary",
  contributionValue: c.contributionValue ?? 0,
  taxTreatment: c.taxTreatment ?? "pre_tax",
  employerMatchValue:
    c.employerMatchValue == null ? null : String(c.employerMatchValue),
  employerMaxMatchPct:
    c.employerMaxMatchPct == null ? null : String(c.employerMaxMatchPct),
  fromBonus: c.fromBonus,
});

/** Run once per row set: after the profile and any What-If sandbox apply, before any yearly figure. */
export function capEffectiveContribs<R extends CapPassRow>(
  rows: readonly R[],
  ctx: CapPassContext,
): (R & CappedRowFields)[] {
  return capPassWithYearMoney(rows, ctx).rows;
}

/** capEffectiveContribs, with each row's money that year after the cut (rowYearMoney), when asked. */
export function capPassWithYearMoney<R extends CapPassRow>(
  rows: readonly R[],
  ctx: CapPassContext,
) {
  // Always from the configured values (a re-run never compounds).
  const configured = rows.map(({ ...r }) => {
    const fields = r as Partial<CappedRowFields>;
    delete fields.cappedValue;
    delete fields.cap;
    delete (fields as { capPassed?: true }).capPassed;
    return r as R;
  });
  const passRows = configured.map(asContributionRow);
  const amounts = rowAmountsOverChecks(passRows, ctx);
  const { annualById } = amounts;
  const matchCut = matchWithCuts(passRows, amounts, ctx.limits, () => null);
  const matchAt = (scaled: ReadonlySet<number>, factor: number) =>
    matchCut((id) => (scaled.has(id) ? factor : 1));
  const matchAt1 = matchAt(new Set(), 1);

  const { byRow } = capContributionsByLimitGroup(
    configured.map((c) => ({
      id: c.id,
      personId: c.personId,
      account: c.performanceAccountId,
      accountType: c.accountType,
      hsaCoverageType: c.hsaCoverageType ?? null,
      employeeAnnual: annualById.get(c.id)!,
      employerAnnual: matchAt1.get(c.id)!.matchAnnual,
      ...(jobEnded(c.jobId, ctx.jobSalaries) && { alreadyIn: true as const }),
      // Pre-tax and HSA payroll money is left out of W-2 wages.
      reducesCompensation:
        isPaidThroughPayroll(c) &&
        (isPreTaxTreatment(c.taxTreatment ?? "pre_tax") ||
          isHsaTreatment(c.taxTreatment ?? "pre_tax")),
    })),
    {
      taxYear: ctx.taxYear,
      filingStatus: ctx.filingStatus,
      limits: ctx.limits,
      people: ctx.people.map((p) => ({
        ...p,
        wages: sumBy(
          ctx.jobSalaries.filter((js) => js.job.personId === p.id),
          jobPay,
        ),
      })),
      // A match figured on the contribution moves with the cut.
      employerAt: (rowIds, factor) => {
        const m = matchAt(new Set(rowIds), factor);
        return sumBy(rowIds, (id) => m.get(id)!.matchAnnual);
      },
    },
  );

  // A row's room: one unit of its value is linear money this year (rowAmountsOverChecks).
  const units = rowAmountsOverChecks(
    passRows.map((r) => ({ ...r, contributionValue: 1 })),
    ctx,
  ).annualById;
  const roomOf = rowRooms(
    configured,
    byRow,
    (id) => units.get(id)!,
    (c) => jobEnded(c.jobId, ctx.jobSalaries),
  );
  const limited = new Set(
    configured.filter((c) => getLimitGroup(c.accountType)).map((c) => c.id),
  );
  const factorOf = (id: number) =>
    limited.has(id) ? keptShare(byRow.get(id)!) : 1;
  const capped = configured.map((c): R & CappedRowFields => {
    const cap = byRow.get(c.id)!;
    if (!getLimitGroup(c.accountType)) return { ...c, capPassed: true };
    return {
      ...c,
      capPassed: true,
      cap,
      payThisYear: amounts.salaryById.get(c.id)!,
      cappedValue: Number(c.contributionValue ?? 0) * keptShare(cap),
      ...roomOf(c),
    };
  });
  const yearMoney = () =>
    rowYearMoney(passRows, amounts, ctx, factorOf, capped);
  return { rows: capped, yearMoney };
}
