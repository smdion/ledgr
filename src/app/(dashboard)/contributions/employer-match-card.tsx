/** The Contributions page's Employer Match card: the household's match, then each account's. */

import { Card } from "@/components/ui/card";
import {
  getPeriodSuffix,
  toContributionPeriod,
  type ContributionPeriod,
} from "@/components/contributions/contrib-period-toggle";
import { showsMatch } from "@/components/contributions/shown-people";
import {
  isNotRecorded,
  SoFarMoney,
} from "@/components/contributions/so-far-money";
import { JOINT_OWNER_LABEL } from "@/lib/config/display-labels/owners";
import { MATCH_TRUE_UP_NOT_COVERED } from "@/lib/config/plan-exclusions";
import type {
  AccountTypeSnapshot,
  PersonSnapshot,
} from "@/lib/pure/contributions/summary.types";
import { marksOfTotal } from "@/lib/pure/contributions/money-so-far";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { categoryChartHex } from "@/lib/utils/colors";
import { formatCurrency } from "@/lib/utils/format";

type View = { period: ContributionPeriod; viewMode: ViewMode };

export function EmployerMatchCard({
  totalEmployerMatch,
  people,
  jointAccountTypes,
  avgPeriodsPerYear,
  ...view
}: View & {
  totalEmployerMatch: number;
  people: Pick<PersonSnapshot, "person" | "accountTypes" | "checksThisYear">[];
  jointAccountTypes: AccountTypeSnapshot[];
  avgPeriodsPerYear: number;
}) {
  const matched = (accounts: AccountTypeSnapshot[]) =>
    accounts.filter((a) => showsMatch(a, view.viewMode));
  const soFar = marksOfTotal([
    ...people.flatMap((p) => matched(p.accountTypes)),
    ...matched(jointAccountTypes),
  ]);
  return (
    <Card title="Employer Match" className="mb-6">
      <div className="flex items-center gap-4 py-2">
        <div className="text-2xl font-bold text-emerald-600">
          <SoFarMoney card={{ soFar }} viewMode={view.viewMode}>
            {formatCurrency(
              toContributionPeriod(
                totalEmployerMatch,
                avgPeriodsPerYear,
                view.period,
              ),
            )}
            <span className="text-muted ml-1 text-sm font-normal">
              {view.viewMode === "ytd" && view.period === "annual"
                ? "so far"
                : getPeriodSuffix(view.period)}
            </span>
          </SoFarMoney>
        </div>
        <span className="text-muted text-sm">
          {formatCurrency(totalEmployerMatch)} employer match this year across
          all accounts
        </span>
      </div>
      <table className="mt-2 w-full text-sm">
        <thead>
          <tr className="text-muted border-b text-xs">
            <th className="py-1 text-left font-normal">Account</th>
            <th className="py-1 text-right font-normal">Employee</th>
            <th className="py-1 text-right font-normal">Match</th>
            <th className="py-1 text-right font-normal">Total</th>
          </tr>
        </thead>
        <tbody>
          {people.flatMap((person) =>
            matched(person.accountTypes).map((a) => (
              <MatchRow
                key={`${person.person.id}-${a.groupKey}`}
                a={a}
                owner={people.length > 1 ? person.person.name : null}
                checks={person.checksThisYear}
                {...view}
              />
            )),
          )}
          {matched(jointAccountTypes).map((a) => (
            <MatchRow
              key={`joint-${a.groupKey}`}
              a={a}
              owner={JOINT_OWNER_LABEL}
              checks={avgPeriodsPerYear}
              {...view}
            />
          ))}
        </tbody>
      </table>
      <p className="text-caption text-faint mt-2">
        {MATCH_TRUE_UP_NOT_COVERED}
      </p>
    </Card>
  );
}

/** One account's own money, match and total. `checks` is its owner's paychecks this year. */
function MatchRow({
  a,
  owner,
  checks,
  period,
  viewMode,
}: View & { a: AccountTypeSnapshot; owner: string | null; checks: number }) {
  const { employeeContrib, employerMatch, totalContrib } = a.views[viewMode];
  const hasFigure = !isNotRecorded(a, viewMode);
  const money = (annual: number) =>
    formatCurrency(toContributionPeriod(annual, checks, period));
  return (
    <tr className="border-subtle border-b">
      <td className="py-1.5">
        <span className="flex items-center gap-2">
          <span
            className="h-2 w-2 shrink-0 rounded-full"
            style={{ backgroundColor: categoryChartHex(a.categoryKey, false) }}
          />
          {a.accountType}
          {owner !== null && (
            <span className="text-muted text-xs">({owner})</span>
          )}
        </span>
      </td>
      <td className="py-1.5 text-right">
        <SoFarMoney card={a} viewMode={viewMode}>
          {money(employeeContrib)}
        </SoFarMoney>
      </td>
      <td className="py-1.5 text-right text-emerald-600">
        {hasFigure && money(employerMatch)}
      </td>
      <td className="py-1.5 text-right font-medium">
        {hasFigure && money(totalContrib)}
      </td>
    </tr>
  );
}
