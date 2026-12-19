import {
  isAfterTaxTreatment,
  isHsaTreatment,
  isPreTaxTreatment,
  isTaxFree,
} from "@/lib/config/account-types";
import { contributionGroup, newGroupEntry } from "./contribution-group";
import { jointGroupSnapshot, type JointGroup } from "./joint-group-snapshot";
import { computeGroupedEmployerMatch } from "@/lib/pure/contributions/employer-match";
import { groupableMatchRow } from "@/lib/pure/contributions/groupable-match-row";
import { personLimitCoverage } from "@/lib/pure/contributions/limit-coverage";
import {
  contribRemainingFraction,
  monthsDoneYtd,
} from "@/lib/pure/paycheck/pay-periods-in-year";
import { rowYearLeft } from "@/lib/pure/paycheck/job-last-check";
import { isPaidThroughPayroll } from "@/lib/pure/paycheck/bonus";
import type { PayCalendarDay } from "@/lib/utils/date";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";
import { jointRowAmounts } from "@/lib/pure/contributions/row-amounts";
import type { AccountMoney } from "./account-money-shares";

/** Money counted so far: the year to date, and the Year-End estimate built on it. */
function addSoFar({ entry, soFar }: JointGroup, money: AccountMoney) {
  soFar.contributions += money.contributions;
  soFar.employerMatch += money.employerMatch;
  entry.blendedEmployee += money.contributions;
  entry.blendedMatch += money.employerMatch;
}

/** The household's joint rows, one card per group (contributionGroup's
 *  groupKey, as a person's rows are grouped into their entries). */
export function jointAccountRows(
  contributions: ContributionAccountRow[],
  jobs: Parameters<typeof jointRowAmounts>[1],
  perfLabelMap: Map<number, string>,
  asOfDate: PayCalendarDay,
  accountsWithFigures: ReadonlySet<number>,
  contributionActualMap: ReadonlyMap<number, AccountMoney>,
  contributedThrough: Map<number, string>,
  householdAge: number,
  limitsRecord: Record<string, number>,
  jointAccountTypes: AccountTypeSnapshot[],
  cap: Omit<Parameters<typeof personLimitCoverage>[1], "rows" | "personId">,
) {
  const household = { ...cap, rows: contributions };
  const rows = jointRowAmounts(contributions, jobs, asOfDate);
  // Grouped as the Projection groups them; no room bound: a joint row has no one person's IRS room.
  const matchByRow = computeGroupedEmployerMatch(
    rows.map((r) => groupableMatchRow(r.row, r.annual, r.salary, null)),
    limitsRecord,
  );
  const groups = new Map<string, JointGroup>();
  for (const { row: c, annual, periodsPerYear } of rows) {
    // computeGroupedEmployerMatch sets every row it is given.
    const { matchAnnual, matchAvailableAnnual } = matchByRow.get(c.id)!;
    const linkedPerfLabel = c.performanceAccountId
      ? perfLabelMap.get(c.performanceAccountId)
      : null;
    const group = contributionGroup(c, linkedPerfLabel);
    const g = groups.get(group.groupKey) ?? {
      entry: newGroupEntry(group, c, true),
      rows: [],
      soFar: { contributions: 0, employerMatch: 0 },
    };
    groups.set(group.groupKey, g);
    g.rows.push(c);
    const e = g.entry;
    e.employee += annual;
    e.match += matchAnnual;
    e.matchAvailable += matchAvailableAnnual;
    if (isPreTaxTreatment(c.taxTreatment)) e.trad += annual;
    if (isTaxFree(c.taxTreatment)) e.taxFree += annual;
    if (isAfterTaxTreatment(c.taxTreatment)) e.afterTax += annual;
    if (isHsaTreatment(c.taxTreatment)) e.hsa += annual;
    // Same isPayrollDeducted resolution as the per-person rows.
    if (isPaidThroughPayroll(c)) e.payrollDeducted += annual;
    else e.nonPayroll += annual;

    // Actuals (live, or stored for a viewer without the portfolio permission): YTD is the row's
    // share of its account's money (splitYtdActuals); Year-End adds the rest on its own schedule.
    const accountId = c.performanceAccountId;
    if (accountId != null) e.performanceAccountIds.add(accountId);
    const actual =
      accountId != null && accountsWithFigures.has(accountId)
        ? contributionActualMap.get(c.id)
        : undefined;
    if (accountId == null || !actual) {
      addSoFar(g, { contributions: annual, employerMatch: matchAnnual });
      continue;
    }
    addSoFar(g, actual);
    const remaining = contribRemainingFraction(c.contributionMethod, {
      // A joint contribution has no job: no anchor payday to walk.
      ...rowYearLeft(undefined, asOfDate, periodsPerYear),
      monthsElapsed: monthsDoneYtd(asOfDate, contributedThrough.get(accountId)),
    });
    e.blendedEmployee += annual * remaining;
    e.blendedMatch += matchAnnual * remaining;
  }
  // The coverage the cap sizes the row's owner at (Family on a shared limit), else the row's own.
  const coverageOf = (r: ContributionAccountRow) =>
    personLimitCoverage(r.accountType, {
      ...household,
      personId: r.personId,
    }) ??
    r.hsaCoverageType ??
    null;
  for (const [groupKey, g] of groups)
    jointAccountTypes.push(
      jointGroupSnapshot(groupKey, g, coverageOf, householdAge, limitsRecord),
    );
}
