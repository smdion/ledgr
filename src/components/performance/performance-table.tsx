"use client";

import { COST_KINDS } from "@/lib/config/performance-help";
import React from "react";
import { Lock, LockOpen } from "lucide-react";
import { HelpTip } from "@/components/ui/help-tip";
import { PERFORMANCE_TABLE_TIPS } from "@/lib/config/display-labels/performance-tips";
import { EDIT_LOCK_WORDS } from "@/lib/config/display-labels/edit-lock";
import { YearRow } from "./year-row";
import type {
  AnnualRow,
  AccountRow,
  MasterAccount,
  EditingCell,
} from "./types";
import {
  accountTypeToPerformanceCategory,
  PERF_CATEGORY_ALL,
  PERF_CATEGORY_RETIREMENT,
} from "@/lib/config/display-labels";
import { isRetirementMoney } from "@/lib/config/account-types";

type PerformanceTableProps = {
  filtered: AnnualRow[];
  accountRows: AccountRow[];
  masterAccounts: MasterAccount[];
  activeCategory: string;
  expandedYears: Set<number>;
  onToggleYear: (year: number) => void;
  editingCell: EditingCell;
  editValue: string;
  onStartEdit: (
    type: "annual" | "account" | "master" | "basis",
    id: number,
    field: string,
    currentValue: number,
  ) => void;
  onEditValueChange: (v: string) => void;
  onSaveEdit: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  canEdit?: boolean;
  locked?: boolean;
  onToggleLock?: () => void;
  showBasis: boolean;
  showUnrealized: boolean;
  onlyBasis: boolean;
  onOpenNotes?: (account: AccountRow) => void;
};

export function PerformanceTable({
  filtered,
  accountRows,
  masterAccounts,
  activeCategory,
  expandedYears,
  onToggleYear,
  editingCell,
  editValue,
  onStartEdit,
  onEditValueChange,
  onSaveEdit,
  onKeyDown,
  canEdit,
  onOpenNotes,
  locked,
  onToggleLock,
  showBasis,
  showUnrealized,
  onlyBasis,
}: PerformanceTableProps) {
  const years = Array.from(new Set(filtered.map((r) => r.year))).sort(
    (a, b) => b - a,
  );

  return (
    <div className="bg-surface-primary overflow-x-auto rounded-lg border shadow-sm">
      <table className="w-full text-sm">
        <thead>
          <tr className="bg-surface-sunken border-b">
            <th className="text-muted px-4 py-3 text-left font-medium whitespace-nowrap">
              Year
            </th>
            {!onlyBasis && (
              <>
                <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
                  Beginning
                </th>
                <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
                  Total Contributions
                </th>
                <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
                  Employer Match
                  <HelpTip text={PERFORMANCE_TABLE_TIPS.employerMatch} />
                </th>
                <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
                  Distributions
                  <HelpTip text={PERFORMANCE_TABLE_TIPS.distributions} />
                </th>
                <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
                  Rollovers
                  <HelpTip text={PERFORMANCE_TABLE_TIPS.rollovers} />
                </th>
                <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
                  Fees
                  <HelpTip
                    text={`${COST_KINDS.accountFees.label}: ${COST_KINDS.accountFees.help} ${COST_KINDS.fundCosts.label} (expense ratios) aren't here — they're inside the funds' prices and already in Gain/Loss; see Benchmarks.`}
                  />
                </th>
                <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
                  Gain/Loss
                  <HelpTip text={PERFORMANCE_TABLE_TIPS.gainLoss} />
                </th>
                <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
                  Ending
                  <HelpTip text={PERFORMANCE_TABLE_TIPS.ending} />
                </th>
              </>
            )}
            {showBasis && (
              <>
                <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
                  Cost Basis
                  <HelpTip text={PERFORMANCE_TABLE_TIPS.costBasis} />
                </th>
                <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
                  Contribution Basis
                  <HelpTip text={PERFORMANCE_TABLE_TIPS.contributionBasis} />
                </th>
                <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
                  Conversion Basis
                  <HelpTip text={PERFORMANCE_TABLE_TIPS.conversionBasis} />
                </th>
              </>
            )}
            {showUnrealized && (
              <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
                Unrealized
                <HelpTip text={PERFORMANCE_TABLE_TIPS.unrealized} />
              </th>
            )}
            <th className="text-muted px-4 py-3 text-right font-medium whitespace-nowrap">
              <span className="inline-flex items-center justify-end gap-1">
                {!onlyBasis && (
                  <>
                    Return
                    <HelpTip text={PERFORMANCE_TABLE_TIPS.return} />
                  </>
                )}
                {onToggleLock && (
                  <button
                    onClick={onToggleLock}
                    className="text-faint hover:text-primary ml-1 transition-colors"
                    title={EDIT_LOCK_WORDS.own[locked ? "unlock" : "lock"]}
                  >
                    {locked ? (
                      <Lock className="h-3.5 w-3.5" />
                    ) : (
                      <LockOpen className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {years.map((year) => {
            const row = filtered.find((r) => r.year === year);
            if (!row) return null;
            const isExpanded = expandedYears.has(year);
            const yearAccountsAll = accountRows
              .filter((a) => {
                if (a.year !== year) return false;
                if (activeCategory === PERF_CATEGORY_ALL) return true;
                if (activeCategory === PERF_CATEGORY_RETIREMENT)
                  return isRetirementMoney(a.parentCategory);
                return (
                  accountTypeToPerformanceCategory(a.accountType) ===
                  activeCategory
                );
              })
              .sort(
                (a, b) =>
                  a.displayOrder - b.displayOrder ||
                  a.institution.localeCompare(b.institution),
              );
            // Sort active accounts first, inactive after
            const activeAccounts = yearAccountsAll.filter((a) => {
              const master = masterAccounts.find(
                (m) => m.id === a.performanceAccountId,
              );
              return master ? master.isActive : true;
            });
            const inactiveAccounts = yearAccountsAll.filter((a) => {
              const master = masterAccounts.find(
                (m) => m.id === a.performanceAccountId,
              );
              return master ? !master.isActive : false;
            });
            const yearAccounts = [...activeAccounts, ...inactiveAccounts];

            return (
              <YearRow
                key={year}
                row={row}
                accounts={yearAccounts}
                activeAccountCount={activeAccounts.length}
                isExpanded={isExpanded}
                onToggle={() => onToggleYear(year)}
                showAccounts={true}
                editingCell={editingCell}
                editValue={editValue}
                onStartEdit={onStartEdit}
                onEditValueChange={onEditValueChange}
                onSaveEdit={onSaveEdit}
                onKeyDown={onKeyDown}
                masterAccounts={masterAccounts}
                showBasis={showBasis}
                showUnrealized={showUnrealized}
                onlyBasis={onlyBasis}
                canEdit={canEdit}
                onOpenNotes={onOpenNotes}
              />
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
