"use client";

import { EngineWarnings } from "@/components/retirement-projection/engine-warnings";
import { Card } from "@/components/ui/card";
import {
  FI_SPENDING_BASIS,
  FI_SPENDING_TITLE,
  FI_TARGET_RULE,
  fiSpendingIssueNote,
  fiSpendingNoProjectionNote,
} from "@/lib/config/display-labels";
import { isAdmin, useUser } from "@/lib/context/user-context";
import type { PlanStart } from "@/lib/pure/household/household-timeline";
import type { FiSpendingBasis } from "@/lib/pure/net-worth/fi-target";
import { HelpTip } from "@/components/ui/help-tip";
import { NotConfiguredNotice } from "@/components/ui/not-configured-notice";
import { FINANCIAL_INDEPENDENCE_TIPS } from "@/lib/config/display-labels/net-worth";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { formatTrimmedPercent } from "@/lib/utils/percent";
import { useProjectedFiYear } from "@/lib/hooks/use-dashboard-projection";
import { NoSnapshotNote } from "@/components/net-worth/no-snapshot-note";
import { FI_TARGET_LABELS } from "@/lib/config/display-labels";
import { RETIREMENT_PROFILE_PLACE } from "@/lib/config/profile-tabs";

export function FinancialIndependenceCard({
  fiTarget,
  asOf,
  fiProgress,
  portfolioTotal,
  cash,
  fiRate,
  fiRateIsDefault,
  hasSnapshot,
  fiSpending,
}: {
  /** Null with fiProgress: Social Security covers the Retirement budget. */
  fiTarget: number | null;
  /** The date whose dollars fiTarget is in. */
  asOf: PlanStart;
  /** False with no portfolio snapshot: the target shows, progress doesn't. */
  hasSnapshot: boolean;
  fiProgress: number | null;
  portfolioTotal: number;
  cash: number;
  fiRate: number;
  fiRateIsDefault?: boolean;
  /** The spending the target covers, and why it isn't the one chosen. */
  fiSpending: FiSpendingBasis;
}) {
  const projected = useProjectedFiYear(fiTarget, cash, asOf);
  const reached = fiProgress !== null && fiProgress >= 1;
  const canTake = isAdmin(useUser());
  const spendingNotes = [
    ...(fiSpending.noProjection ? [fiSpendingNoProjectionNote(canTake)] : []),
    ...fiSpending.budgetIssues.map((i) => fiSpendingIssueNote(i, canTake)),
  ];
  return (
    <Card
      title={
        <>
          Financial Independence{" "}
          <HelpTip
            text={`The amount you need invested so that your FI rate covers your expenses indefinitely. The FI rate is the active Retirement Profile's, set on ${RETIREMENT_PROFILE_PLACE}.`}
          />
        </>
      }
      className="mb-6"
    >
      <div className="space-y-3 text-sm">
        <div className="border-subtle flex justify-between border-b py-2">
          <span className="text-muted">{FI_SPENDING_TITLE}</span>
          <span className="font-medium">
            {fiTarget === null ? "—" : formatCurrency(fiTarget * fiRate)}
          </span>
        </div>
        <div className="border-subtle flex justify-between border-b py-2">
          <span className="text-muted">
            FI rate{" "}
            <HelpTip
              text={`The active Retirement Profile's FI rate, set on ${RETIREMENT_PROFILE_PLACE}. ${FI_TARGET_RULE}`}
            />
          </span>
          <span className="text-right font-medium">
            {formatTrimmedPercent(fiRate)}
            {fiRateIsDefault && (
              <span className="block text-xs font-normal text-amber-600 dark:text-amber-400">
                using default {formatTrimmedPercent(fiRate)} — set it on{" "}
                {RETIREMENT_PROFILE_PLACE}
              </span>
            )}
          </span>
        </div>
        <div className="border-subtle flex justify-between border-b py-2">
          <span className="text-muted">FI target (spending ÷ FI rate)</span>
          <span className="font-medium">
            {fiTarget === null
              ? FI_TARGET_LABELS.covered
              : formatCurrency(fiTarget)}
          </span>
        </div>
        <div className="border-subtle flex justify-between border-b py-2">
          <span className="text-muted">
            Investments + cash{" "}
            <HelpTip text={FINANCIAL_INDEPENDENCE_TIPS.liquidNetWorth} />
          </span>
          {!hasSnapshot ? (
            <NoSnapshotNote />
          ) : (
            <span className="font-medium">
              {formatCurrency(portfolioTotal + cash)}
            </span>
          )}
        </div>
        <div className="flex justify-between py-2 font-semibold">
          <span>Progress</span>
          {!hasSnapshot ? (
            <NoSnapshotNote />
          ) : (
            <span className={reached ? "text-green-700" : "text-blue-700"}>
              {fiProgress === null ? "—" : formatPercent(fiProgress)}
            </span>
          )}
        </div>
        <div className="border-subtle text-muted border-t py-2 text-xs">
          <div className="flex justify-between">
            <span>
              Projected FI Year{" "}
              <HelpTip text={FINANCIAL_INDEPENDENCE_TIPS.fiYear} />
            </span>
            <span className="text-primary font-medium">
              {reached
                ? "Reached"
                : fiTarget === null || projected.notConfigured !== null
                  ? "—"
                  : projected.isLoading
                    ? "…"
                    : !projected.hasProjection
                      ? "Set up retirement"
                      : projected.fi === null
                        ? "Not reached in the projection"
                        : String(projected.fi.year)}
            </span>
          </div>
          {projected.fi !== null && !reached && (
            <div className="text-caption text-faint mt-0.5 text-right">
              From your projection
            </div>
          )}
        </div>
        {projected.notConfigured !== null && !reached && fiTarget !== null && (
          <NotConfiguredNotice reason={projected.notConfigured} />
        )}
        <div className="text-caption text-faint space-y-1">
          <p>{FI_SPENDING_BASIS[fiSpending.mode]}</p>
          {spendingNotes.map((note) => (
            <p key={note} className="text-amber-600 dark:text-amber-400">
              {note}
            </p>
          ))}
        </div>
        <EngineWarnings
          warnings={
            fiSpending.socialSecurityMark ? [fiSpending.socialSecurityMark] : []
          }
        />
      </div>
    </Card>
  );
}
