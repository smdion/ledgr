"use client";

import { FocusLink } from "@/components/ui/focus-link";
import { memo } from "react";
import { useToday } from "@/lib/hooks/use-today";
import { trpc } from "@/lib/trpc";
import { Card, ProgressBar } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatCurrency, formatNumber } from "@/lib/utils/format";
import { useIntegerSetting } from "@/lib/hooks/use-profile-id-setting";
import { sumBy } from "@/lib/utils/math";
import { useSavingsProjectionYears } from "@/lib/hooks/use-savings-projection-years";
import {
  monthStarts,
  upcomingOccurrences,
  plannedWithdrawals,
} from "@/lib/pure/savings/savings-projection";
import {
  goalProjectionsOf,
  poolByYearOf,
} from "@/lib/pure/savings/goal-projections";
import { usePoolInputs } from "@/lib/hooks/use-pool-inputs";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { CardQueryBoundary, LoadingCard, queryPending } from "./utils";
import { SK_EFUND_BUDGET_COLUMN } from "@/lib/constants/settings-keys";
import { renderEfundNeeded } from "./savings-goals-card-efund";
import { CARD_GOAL_DOT, cardGoalLine } from "./savings-goals-card-status";

function SavingsGoalsCardImpl() {
  const now = useToday();
  const canEdit = isAdmin(useUser()); // the column is saved for the household
  const [efundBudgetColumn, setEfundBudgetColumn] = useIntegerSetting(
    SK_EFUND_BUDGET_COLUMN,
    -1,
  );
  const efundTierInput =
    efundBudgetColumn >= 0
      ? { budgetTierOverride: efundBudgetColumn }
      : undefined;
  const summary = trpc.savings.computeSummary.useQuery(efundTierInput);
  const { data } = summary;
  const { data: reimbursementsData } =
    trpc.savings.listEfundReimbursements.useQuery();
  const [projectionYears, , yearsLoaded] = useSavingsProjectionYears();
  const pay = usePoolInputs();
  if (queryPending(summary))
    return <CardQueryBoundary title="Savings Goals" query={summary} />;
  if (!data) return null;
  // The verdicts below read the chosen years: wait for the stored value.
  if (!yearsLoaded) return <LoadingCard title="Savings Goals" />;

  const {
    savings,
    efund,
    budgetTierLabels,
    efundTierIndex,
    goals: rawGoals,
    plannedTransactions,
  } = data;

  // Each goal judged by the Savings page's rule, on the Savings page's projection of it.
  const months = projectionYears * 12;
  const monthDates = monthStarts(now, months);
  const poolByYear = poolByYearOf(
    pay.paycheckData,
    pay.maxMonthlyFunding,
    pay.budgetMonthlyTotal,
    { startYear: now.getFullYear(), projectionYears },
  );
  const goalLines = new Map(
    goalProjectionsOf(data, poolByYear, now, months).map((gp) => {
      const rows = plannedTransactions.filter((t) => t.goalId === gp.goalId);
      const upcoming = upcomingOccurrences(rows, now, months);
      const planned = plannedWithdrawals(upcoming);
      const totalPlanned = sumBy(planned, (o) => -o.tx.amount);
      return [gp.goalId, cardGoalLine(gp, monthDates, now, totalPlanned)];
    }),
  );

  return (
    <Card title="Savings Goals" href="/savings">
      {efund && efund.monthsCovered !== null && (
        <div className="border-subtle mb-3 border-b pb-3">
          <div className="mb-2 flex items-center justify-between">
            <p className="text-muted text-xs font-medium tracking-wide uppercase">
              Income Replacement
            </p>
            <SegmentedControl
              look="tray-sm"
              ariaLabel="Budget column for income replacement"
              reselect
              disabled={!canEdit}
              value={efundTierIndex}
              onChange={setEfundBudgetColumn}
              options={budgetTierLabels.map((label: string, index: number) => ({
                value: index,
                label,
              }))}
            />
          </div>
          <ProgressBar
            value={efund.progress}
            label={`${efund.targetMonths}mo target: ${formatCurrency(efund.targetAmount)}`}
            variant={efund.progress >= 1 ? "success" : "warning"}
            tooltip={`Emergency fund: ${formatCurrency(efund.balanceWithRepay)} with repay toward ${formatCurrency(efund.targetAmount)} (${efund.targetMonths} months of essential expenses)`}
          />
          <div className="mt-2 space-y-0.5 text-sm">
            <div className="flex justify-between">
              <span className="text-muted">Current Fund</span>
              <span className="text-primary">
                {formatCurrency(efund.rawBalance)}
              </span>
            </div>
            {efund.outstandingSelfLoans > 0 && (
              <>
                <div className="flex justify-between">
                  <span className="text-muted">Self-Loan</span>
                  <span className="text-amber-600">
                    {formatCurrency(efund.outstandingSelfLoans)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted">With Repay</span>
                  <span className="text-primary font-medium">
                    {formatCurrency(efund.balanceWithRepay)}
                  </span>
                </div>
              </>
            )}
            <div className="flex justify-between">
              <span className="text-muted">Current Months</span>
              <span className="text-primary">
                {formatNumber(efund.monthsCovered!, 2)}
              </span>
            </div>
            {efund.outstandingSelfLoans > 0 &&
              efund.monthsCoveredWithRepay !== null && (
                <div className="flex justify-between">
                  <span className="text-muted">Repaid Months</span>
                  <span className="text-primary">
                    {formatNumber(efund.monthsCoveredWithRepay, 2)}
                  </span>
                </div>
              )}
            {(reimbursementsData?.total ?? 0) > 0 && (
              <div className="flex justify-between">
                <span className="text-muted">Pending Reimb.</span>
                <span className="text-amber-600">
                  +{formatCurrency(reimbursementsData!.total)}
                </span>
              </div>
            )}
            <div className="flex justify-between font-medium">
              <span className="text-muted">Needed</span>
              {renderEfundNeeded(efund)}
            </div>
          </div>
        </div>
      )}
      <div className="space-y-2">
        {[...savings.goals]
          .sort((a, b) => {
            const rawA = rawGoals.find(
              (rg: { id: number }) => rg.id === a.goalId,
            ) as { isEmergencyFund?: boolean } | undefined;
            const rawB = rawGoals.find(
              (rg: { id: number }) => rg.id === b.goalId,
            ) as { isEmergencyFund?: boolean } | undefined;
            // Emergency fund (Income Replacement) always first
            if (rawA?.isEmergencyFund && !rawB?.isEmergencyFund) return -1;
            if (!rawA?.isEmergencyFund && rawB?.isEmergencyFund) return 1;
            // Then alphabetical by name
            return a.name.localeCompare(b.name);
          })
          .map((g) => {
            const raw = rawGoals.find(
              (rg: { id: number }) => rg.id === g.goalId,
            ) as { id: number; parentGoalId: number | null } | undefined;
            // Skip child goals — they're shown under their parent on the savings page
            if (raw?.parentGoalId) return null;
            const status = goalLines.get(g.goalId);
            const dotColor = CARD_GOAL_DOT[status?.kind ?? "none"];
            return (
              <div key={g.goalId}>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-muted flex items-center gap-1.5">
                    <span
                      className={`inline-block h-2 w-2 rounded-full ${dotColor}`}
                    />
                    <FocusLink
                      focus={{ topic: "savingsGoal", goalId: g.goalId }}
                      className="hover:text-primary hover:underline"
                    >
                      {g.name}
                    </FocusLink>
                  </span>
                  <span className="text-primary">
                    {formatCurrency(g.current)}
                  </span>
                </div>
                <div className="flex items-start justify-between">
                  {status?.kind === "planned" ? (
                    <span className="text-caption text-green-600">
                      {formatCurrency(status.totalPlanned)} planned in the next{" "}
                      {projectionYears} yr
                    </span>
                  ) : status?.kind === "overdrawn" ? (
                    <div className="text-caption space-y-0.5 text-red-600">
                      {status.shortfalls.slice(0, 3).map((s) => (
                        <div key={s.month}>
                          <span>
                            -{formatCurrency(s.amount)} in {s.month}
                          </span>
                          {s.descriptions.length > 0 && (
                            <span className="ml-1 text-red-400">
                              ({s.descriptions.join(", ")})
                            </span>
                          )}
                        </div>
                      ))}
                      {status.shortfalls.length > 3 && (
                        <div className="text-red-500">
                          +{status.shortfalls.length - 3} more
                        </div>
                      )}
                    </div>
                  ) : status?.kind === "needed" && status.needed ? (
                    <span className="text-caption text-red-600">
                      {formatCurrency(status.needed)} needed
                      {status.noContribution ? " — no contribution" : ""}
                    </span>
                  ) : status?.kind === "toGo" ? (
                    <span className="text-caption text-amber-600">
                      {formatCurrency(status.needed)} to go — ~{status.months}mo
                    </span>
                  ) : status?.kind === "note" ? (
                    <span className="text-caption text-amber-600">
                      {status.label}
                    </span>
                  ) : status?.kind === "funded" ? (
                    <span className="text-caption text-green-600">Funded</span>
                  ) : (
                    <span />
                  )}
                  {g.monthlyAllocation > 0 && (
                    <span className="text-caption text-faint">
                      {formatCurrency(g.monthlyAllocation)}/mo
                    </span>
                  )}
                </div>
              </div>
            );
          })}
      </div>
      <div className="border-subtle mt-3 flex justify-between border-t pt-3 text-sm">
        <span className="text-muted">Monthly pool</span>
        <span className="text-primary font-medium">
          {formatCurrency(sumBy(savings.goals, (g) => g.monthlyAllocation))}
          /mo
        </span>
      </div>
    </Card>
  );
}

export const SavingsGoalsCard = memo(SavingsGoalsCardImpl);
