import {
  addRowMoney,
  contributionGroup,
  newGroupEntry,
  taxSideOf,
} from "./contribution-group";
import { jointGroupSnapshot, type JointGroup } from "./joint-group-snapshot";
import { computeGroupedEmployerMatch } from "@/lib/pure/contributions/employer-match";
import { groupableMatchRow } from "@/lib/pure/contributions/groupable-match-row";
import { personLimitCoverage } from "@/lib/pure/contributions/limit-coverage";
import { isPaidThroughPayroll } from "@/lib/pure/paycheck/bonus";
import type { PayCalendarDay } from "@/lib/utils/date";
import type { ContributionAccountRow } from "@/lib/pure/contributions/contribution-account-row";
import type { AccountTypeSnapshot } from "@/lib/pure/contributions/summary.types";
import { jointRowAmounts } from "@/lib/pure/contributions/row-amounts";
import { addMoney, NOTHING, type AccountMoney } from "./account-money-shares";
import type { MoneySoFar } from "./money-so-far";

/** The household's joint rows, one card per group (contributionGroup's
 *  groupKey, as a person's rows are grouped into their entries). */
export function jointAccountRows(
  contributions: ContributionAccountRow[],
  jobs: Parameters<typeof jointRowAmounts>[1],
  perfLabelMap: Map<number, string>,
  asOfDate: PayCalendarDay,
  /** Each active row's money so far (splitYtdActuals). */
  moneySoFar: ReadonlyMap<number, MoneySoFar>,
  /** What each once-a-year amount still brings (yearlyAmountsLeft). */
  yearlyLeft: ReadonlyMap<number, AccountMoney>,
  /** The shares of a year's amounts each row's schedule still brings (YearPlan's `remaining`): only
   *  for a row whose tracked account has money in. */
  remainingByRow: ReadonlyMap<number, AccountMoney>,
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
  for (const { row: c, annual } of rows) {
    // computeGroupedEmployerMatch sets every row it is given.
    const { matchAnnual, matchAvailableAnnual } = matchByRow.get(c.id)!;
    const linkedPerfLabel = c.performanceAccountId
      ? perfLabelMap.get(c.performanceAccountId)
      : null;
    const group = contributionGroup(c, linkedPerfLabel);
    const g = groups.get(group.groupKey) ?? {
      entry: newGroupEntry(group, c, true),
      rows: [],
    };
    groups.set(group.groupKey, g);
    g.rows.push(c);
    const e = g.entry;
    e.employee += annual;
    e.match += matchAnnual;
    e.limitMoney = addMoney(e.limitMoney, {
      contributions: annual,
      employerMatch: matchAnnual,
    });
    e.matchAvailable += matchAvailableAnnual;
    e[taxSideOf(c.taxTreatment)] += annual;
    // Same isPayrollDeducted resolution as the per-person rows.
    if (isPaidThroughPayroll(c)) e.payrollDeducted += annual;
    else e.nonPayroll += annual;

    const accountId = c.performanceAccountId;
    if (accountId != null) e.performanceAccountIds.add(accountId);
    // Year-End: the money so far and the rest on the row's own schedule, or the whole plan while
    // no tracked account has its money.
    const soFar = moneySoFar.get(c.id)!;
    const remaining = remainingByRow.get(c.id);
    const left = yearlyLeft.get(c.id) ?? NOTHING;
    const yearEnd =
      remaining === undefined
        ? { contributions: annual, employerMatch: matchAnnual }
        : {
            contributions:
              soFar.contributions +
              annual * remaining.contributions +
              left.contributions,
            employerMatch:
              soFar.employerMatch +
              matchAnnual * remaining.employerMatch +
              left.employerMatch,
          };
    addRowMoney(e, c, soFar, yearEnd);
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
    jointAccountTypes.push(jointGroupSnapshot(groupKey, g, coverageOf));
}
