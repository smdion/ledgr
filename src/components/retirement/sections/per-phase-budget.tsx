/**
 * The Retirement budget: Budget profile picker (profile + column or weighted summary) and Set
 * amount, under one line on how the strategy spends it. Set amount alone without budget profiles:
 * a plan needs one or the other. Every strategy reads the budget at least as the reference, so the controls follow `isEditable` only.
 */
"use client";

import { HelpTip } from "@/components/ui/help-tip";
import { RETIREMENT_BUDGET_TIPS } from "@/lib/config/display-labels/retirement-help";
import { InlineEdit } from "@/components/ui/inline-edit";
import { Badge } from "@/components/ui/badge";
import { runningStrategyConfig } from "@/lib/config/stored-withdrawal-strategy";
import { strategyBudgetUse } from "@/lib/config/display-labels";
import { retirementBudgetUse } from "@/lib/pure/retirement/strategy-spending";
import { formatCurrency } from "@/lib/utils/format";
import { STATUS_COLORS } from "@/lib/utils/colors";
import type { Settings, BudgetProfileSummaries, IsEditable } from "./types";

type Props = {
  settings: Settings;
  budgetProfileSummaries: BudgetProfileSummaries;
  decumulationBudgetProfileId: number | null | undefined;
  decumulationBudgetColumn: number;
  decumulationExpenseOverride: string | null;
  setDecumulationExpenseOverride: (v: string | null) => void;
  setDecumulationBudgetProfileId: (id: number | null) => void;
  setDecumulationBudgetCol: (col: number | null) => void;
  isEditable: IsEditable;
};

export function PerPhaseBudgetSection({
  settings,
  budgetProfileSummaries,
  decumulationBudgetProfileId,
  decumulationBudgetColumn,
  decumulationExpenseOverride,
  setDecumulationExpenseOverride,
  setDecumulationBudgetProfileId,
  setDecumulationBudgetCol,
  isEditable,
}: Props) {
  const meta = runningStrategyConfig(settings.withdrawalStrategy);
  const profiles = budgetProfileSummaries;
  const hasBudget = profiles.length > 0;

  const decumulationProfile =
    profiles.find((p) => p.id === decumulationBudgetProfileId) ??
    profiles.find((p) => p.isActive);
  const decumulationLabels = decumulationProfile?.columnLabels ?? [];
  const decumulationTotals = decumulationProfile?.columnTotals ?? [];
  const decumulationMonths =
    (decumulationProfile?.columnMonths as number[] | null) ?? null;
  const decumulationWeighted =
    (decumulationProfile?.weightedAnnualTotal as number | null) ?? null;

  return (
    <div>
      <p className="text-muted mb-2 text-xs">
        {strategyBudgetUse(meta.label, retirementBudgetUse(meta.spendingRule))}.
      </p>
      <div className="grid grid-cols-1 gap-x-4 gap-y-2 text-sm @lg:grid-cols-2">
        {hasBudget && (
          <div>
            <span className="text-muted">
              Budget profile
              <HelpTip text={RETIREMENT_BUDGET_TIPS.budget} />
            </span>
            <div className="flex flex-col gap-1 font-medium">
              {decumulationExpenseOverride ? (
                <span className="text-faint text-xs italic">
                  Using the amount you set
                </span>
              ) : (
                <>
                  <select
                    aria-label="Budget profile"
                    className="bg-surface-primary rounded border px-2 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                    value={decumulationBudgetProfileId ?? ""}
                    disabled={!isEditable}
                    onChange={(e) =>
                      setDecumulationBudgetProfileId(
                        e.target.value ? Number(e.target.value) : null,
                      )
                    }
                  >
                    {profiles.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                        {p.isActive ? " (active)" : ""}
                      </option>
                    ))}
                  </select>
                  {decumulationMonths ? (
                    <Badge color="amber" size="sm" case="normal">
                      Weighted: {formatCurrency(decumulationWeighted ?? 0)}
                      /yr
                      <span className="text-caption text-faint ml-1">
                        (
                        {decumulationMonths
                          .map(
                            (m, i) => `${m}mo ${decumulationLabels[i] ?? ""}`,
                          )
                          .join(" +")}
                        )
                      </span>
                    </Badge>
                  ) : decumulationLabels.length >= 2 ? (
                    <select
                      aria-label="Column"
                      className="bg-surface-primary rounded border px-2 py-1 text-sm disabled:cursor-not-allowed disabled:opacity-50"
                      value={decumulationBudgetColumn}
                      disabled={!isEditable}
                      onChange={(e) =>
                        setDecumulationBudgetCol(Number(e.target.value))
                      }
                    >
                      {decumulationLabels.map(
                        (label: string, index: number) => (
                          <option key={label} value={index}>
                            {label} (
                            {formatCurrency(
                              (decumulationTotals[index] ?? 0) * 12,
                            )}
                            /yr)
                          </option>
                        ),
                      )}
                    </select>
                  ) : null}
                </>
              )}
            </div>
          </div>
        )}
        <div>
          <span className="text-muted">
            Set amount
            <HelpTip text={RETIREMENT_BUDGET_TIPS.flatAmount} />
          </span>
          <div className="flex items-center gap-1 font-medium">
            <InlineEdit
              type="dollars"
              value={decumulationExpenseOverride ?? ""}
              onSave={(v) => setDecumulationExpenseOverride(v || null)}
              formatDisplay={(v) =>
                v
                  ? `${formatCurrency(Number(v))}/yr`
                  : hasBudget
                    ? "None (using budget)"
                    : "None"
              }
              className="text-sm"
              isEditable={isEditable}
            />
            {decumulationExpenseOverride && (
              <button
                disabled={!isEditable}
                className={`text-caption hover:text-red-800 disabled:cursor-not-allowed disabled:opacity-50 ${STATUS_COLORS.red.text}`}
                onClick={() => setDecumulationExpenseOverride(null)}
              >
                clear
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
