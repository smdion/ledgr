"use client";

import React from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { ScrollEdges } from "@/components/ui/scroll-edges";
import { TABLE_FIXED_CELL } from "@/components/ui/table-frame";
import { PERFORMANCE_TABLE_TIPS } from "@/lib/config/display-labels/performance-tips";
import { YearRow } from "./year-row";
import type {
  AnnualRow,
  AccountRow,
  MasterAccount,
  EditingCell,
} from "./types";
import { inPerformanceCategory } from "@/lib/pure/investments/annual-rollups";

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
    currentValue: number | null,
  ) => void;
  onEditValueChange: (v: string) => void;
  onSaveEdit: () => void;
  onKeyDown: (e: React.KeyboardEvent) => void;
  canEdit?: boolean;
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
  showBasis,
  showUnrealized,
  onlyBasis,
}: PerformanceTableProps) {
  const years = Array.from(new Set(filtered.map((r) => r.year))).sort(
    (a, b) => b - a,
  );

  return (
    <div className="bg-surface-primary overflow-hidden rounded-lg border shadow-sm">
      <ScrollEdges>
        <table className="w-full text-xs">
          <thead>
            <tr className="bg-surface-sunken border-b">
              <th
                className={`text-muted max-md:bg-surface-sunken px-3 py-2 text-left font-medium whitespace-nowrap max-md:z-10 ${TABLE_FIXED_CELL}`}
              >
                Year
              </th>
              {!onlyBasis && (
                <>
                  <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                    Beginning
                  </th>
                  <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                    Total Contributions
                  </th>
                  <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                    Employer Match
                    <HelpTip text={PERFORMANCE_TABLE_TIPS.employerMatch} />
                  </th>
                  <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                    Distributions
                    <HelpTip text={PERFORMANCE_TABLE_TIPS.distributions} />
                  </th>
                  <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                    Rollovers
                    <HelpTip text={PERFORMANCE_TABLE_TIPS.rollovers} />
                  </th>
                  <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                    Fees
                    <HelpTip text={PERFORMANCE_TABLE_TIPS.fees} />
                  </th>
                  <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                    Gain/Loss
                    <HelpTip text={PERFORMANCE_TABLE_TIPS.gainLoss} />
                  </th>
                  <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                    Ending
                    <HelpTip text={PERFORMANCE_TABLE_TIPS.ending} />
                  </th>
                </>
              )}
              {showBasis && (
                <>
                  <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                    Cost Basis
                    <HelpTip text={PERFORMANCE_TABLE_TIPS.costBasis} />
                  </th>
                  <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                    Contribution Basis
                    <HelpTip text={PERFORMANCE_TABLE_TIPS.contributionBasis} />
                  </th>
                  <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                    Conversion Basis
                    <HelpTip text={PERFORMANCE_TABLE_TIPS.conversionBasis} />
                  </th>
                </>
              )}
              {showUnrealized && (
                <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                  Unrealized
                  <HelpTip text={PERFORMANCE_TABLE_TIPS.unrealized} />
                </th>
              )}
              <th className="text-muted px-3 py-2 text-right font-medium whitespace-nowrap">
                {!onlyBasis && (
                  <>
                    Return
                    <HelpTip text={PERFORMANCE_TABLE_TIPS.return} />
                  </>
                )}
              </th>
            </tr>
          </thead>
          <tbody>
            {years.map((year) => {
              const row = filtered.find((r) => r.year === year);
              if (!row) return null;
              const isExpanded = expandedYears.has(year);
              const yearAccountsAll = accountRows
                .filter(
                  (a) =>
                    a.year === year && inPerformanceCategory(a, activeCategory),
                )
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
      </ScrollEdges>
    </div>
  );
}
