"use client";

/** Performance page content; performance/page.tsx prefetches its queries. */

import React, { useState } from "react";
import { Skeleton, SkeletonChart } from "@/components/ui/skeleton";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { trpc } from "@/lib/trpc";
import { useToday } from "@/lib/hooks/use-today";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { useViewChoice } from "@/lib/hooks/use-view-choice";
import { useInlineNumberEdit } from "@/lib/hooks/use-inline-number-edit";
import { useInvalidateYearEnd } from "@/lib/hooks/use-invalidate-year-end";
import { parseBasisEditField } from "@/components/performance/basis-cell";
import { PERF_CATEGORY_ALL } from "@/lib/config/display-labels";
import { PageHeader } from "@/components/ui/page-header";
import { SlidePanel } from "@/components/ui/slide-panel";
import { EmptyState } from "@/components/ui/empty-state";
import { EMPTY_PAGE_LINKS } from "@/lib/config/display-labels/empty-pages";
import { HelpTip } from "@/components/ui/help-tip";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import { closeYearHelp } from "@/lib/config/close-year-words";
import { CloseYearWindow } from "@/components/performance/close-year-window";
import { RealizedVsAssumedCard } from "@/components/performance/realized-vs-assumed-card";
import { LifetimeSummaryCards } from "@/components/performance/lifetime-summary-cards";
import { CategoryTabs } from "@/components/performance/category-tabs";
import { PerformanceTable } from "@/components/performance/performance-table";
import {
  EDIT_LOCK_KEYS,
  EditLockToggle,
  useEditLock,
} from "@/components/ui/edit-lock-toggle";
import { AccountNotesDialog } from "@/components/performance/account-notes-dialog";
import { PastYearEditDialog } from "@/components/performance/past-year-edit-dialog";
import { UpdatePerformanceForm } from "@/components/performance/update-performance-form";
import { UpdateBasisForm } from "@/components/performance/update-basis-form";
import type {
  AnnualRow,
  AccountRow,
  MasterAccount,
  EditingCell,
} from "@/components/performance/types";
import { basisEntryOf, enteredBasis } from "@/lib/pure/accounts/basis-entry";
import {
  FilteredPerformance,
  usePerformanceFilter,
} from "./filtered-performance";
import { PerformanceUpdated } from "./performance-updated";
import { PerformanceWarnings } from "./performance-warnings";

export function PerformanceContent() {
  const nowYear = useToday().getFullYear();
  const user = useUser();
  const canEdit = isAdmin(user);
  const performance = trpc.performance.computeSummary.useQuery();
  const { data } = performance;
  const { data: freshness } = trpc.settings.getDataFreshness.useQuery();
  const utils = trpc.useUtils();
  const [activeCategory, setActiveCategory] = useState(PERF_CATEGORY_ALL);
  const [expandedYears, setExpandedYears] = useState<Set<number>>(new Set());
  // The year whose window is open: the close itself moves `currentYear` on.
  const [closing, setClosing] = useState<number | null>(null);
  const [showUpdatePerformance, setShowUpdatePerformance] = useState(false);
  const [showUpdateBasis, setShowUpdateBasis] = useState(false);
  const [tableLocked, toggleTableLock] = useEditLock(
    EDIT_LOCK_KEYS.performanceTableEditLocked,
  );
  // Hidden by default: most views don't need basis columns, which add width.
  const [showBasisColumn, setShowBasisColumn] = useViewChoice<boolean>(
    "performance_show_basis_column",
    false,
  );
  const [showUnrealizedColumn, setShowUnrealizedColumn] =
    useViewChoice<boolean>("performance_show_unrealized_column", false);
  const [onlyBasisColumn, setOnlyBasisColumn] = useViewChoice<boolean>(
    "performance_only_basis_column",
    false,
  );
  const [useCustomFilter, setUseCustomFilter] = useViewChoice<boolean>(
    "performance_use_custom_filter",
    false,
  );
  const filter = usePerformanceFilter();

  const updateAnnual = trpc.performance.updateAnnual.useMutation({
    onSuccess: () => utils.performance.computeSummary.invalidate(),
  });
  const updateAccount = trpc.performance.updateAccount.useMutation({
    onSuccess: () => utils.performance.computeSummary.invalidate(),
  });
  const updateCostBasis = trpc.performance.updateCostBasis.useMutation({
    onSuccess: () => utils.performance.computeSummary.invalidate(),
  });
  // Tax Buckets' own mutation: this table and Tax Buckets edit the same figure.
  const updateRothBasis = trpc.taxBuckets.updateRothBasis.useMutation({
    onSuccess: () => {
      utils.performance.computeSummary.invalidate();
      utils.projection.readings.getTaxBuckets.invalidate();
    },
  });
  const [notesAccountId, setNotesAccountId] = useState<number | null>(null);
  const [pastEdit, setPastEdit] = useState<{
    account: AccountRow;
    field: string;
    value: string;
  } | null>(null);
  const invalidateYearEnd = useInvalidateYearEnd();

  const {
    editingKey: editingCell,
    editValue,
    setEditValue,
    startEdit: startEditRaw,
    commit: saveEdit,
    handleKeyDown,
  } = useInlineNumberEdit<NonNullable<EditingCell>>({
    onCommit: ({ type, id, field }, value) => {
      if (type === "annual") {
        updateAnnual.mutate({ id, [field]: value });
      } else if (type === "master") {
        updateCostBasis.mutate({ performanceAccountId: id, costBasis: value });
      } else if (type === "basis") {
        // field is "<basis field>:<ownerPersonId>" — basis is per person.
        const row = data?.accountRows.find((r) => r.id === id) as
          AccountRow | undefined;
        const target = parseBasisEditField(field);
        const owner = row?.basisByOwner?.find(
          (b) => b.ownerPersonId === target?.ownerPersonId,
        );
        if (!row || row.performanceAccountId == null || !target || !owner)
          return;
        const loaded = basisEntryOf(owner);
        updateRothBasis.mutate({
          performanceAccountId: row.performanceAccountId,
          ownerPersonId: owner.ownerPersonId,
          year: row.year,
          ...enteredBasis(owner.recorded === false ? null : loaded, {
            ...loaded,
            [target.field]: String(value),
          }),
        });
      } else {
        // A past year's change can move later years: preview it first.
        const row = (data?.accountRows as AccountRow[] | undefined)?.find(
          (r) => r.id === id,
        );
        if (row && row.year !== data?.currentYear)
          setPastEdit({ account: row, field, value: String(value) });
        else updateAccount.mutate({ id, [field]: value });
      }
    },
  });
  const startEdit = (
    type: "annual" | "account" | "master" | "basis",
    id: number,
    field: string,
    currentValue: number | null,
  ) => {
    if (!canEdit) return;
    startEditRaw({ type, id, field }, currentValue ?? "");
  };

  if (queryPending(performance)) {
    return (
      <QueryBoundary
        query={performance}
        what="performance data"
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-8 w-1/3" />
            <SkeletonChart height={256} />
          </div>
        }
      />
    );
  }

  if (
    !data ||
    (data.accountRows.length === 0 && data.annualRows.length === 0)
  ) {
    return (
      <div>
        <PageHeader title="Annual Performance" />
        <EmptyState
          message="No performance data yet."
          link={EMPTY_PAGE_LINKS.snapshot}
        />
      </div>
    );
  }

  const {
    accountTypeCategories,
    parentCategories,
    currentYear,
    annualRows: annualRowsRaw,
    accountRows,
    masterAccounts,
    lifetimeTotals,
    lastSnapshotDate,
    performanceLastUpdated,
  } = data;
  // Router always produces valid PerfCategory values via getEffectiveCategory.
  const annualRows = annualRowsRaw as AnnualRow[];
  const filtered = annualRows.filter((r) => r.category === activeCategory);

  const typedMasterAccounts = masterAccounts as MasterAccount[];

  // The account whose notes dialog is open.
  const notesAccount =
    notesAccountId !== null
      ? (accountRows as AccountRow[]).find((a) => a.id === notesAccountId)
      : undefined;

  return (
    <div>
      <PageHeader
        title="Annual Performance"
        subtitle={
          <PerformanceUpdated
            performanceLastUpdated={performanceLastUpdated}
            lastSnapshotDate={lastSnapshotDate}
            basisDate={freshness?.basisDate}
          />
        }
      >
        {canEdit && currentYear && (
          <span className="inline-flex items-center gap-2">
            <button
              onClick={() => setShowUpdatePerformance(true)}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-700"
            >
              Update Performance
            </button>
            <button
              onClick={() => setShowUpdateBasis(true)}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm transition-colors hover:bg-indigo-700"
            >
              Update Basis
            </button>
            <span className="inline-flex items-center gap-1">
              <button
                onClick={() => setClosing(currentYear)}
                className="rounded-md bg-amber-600 px-3 py-1.5 text-sm text-white transition-colors hover:bg-amber-700"
              >
                Close {currentYear}
              </button>
              <HelpTip text={closeYearHelp(currentYear)} />
            </span>
          </span>
        )}
      </PageHeader>

      {lifetimeTotals && (
        <LifetimeSummaryCards
          totals={lifetimeTotals}
          snapshotDate={lastSnapshotDate}
        />
      )}

      <StoredDataNotes notes={data.notes} />
      <PerformanceWarnings data={data} masterAccounts={typedMasterAccounts} />

      {canEdit && currentYear && (
        <SlidePanel
          isOpen={showUpdatePerformance}
          onClose={() => setShowUpdatePerformance(false)}
          title={`Update Performance (${currentYear})`}
        >
          <UpdatePerformanceForm
            currentYear={currentYear}
            accountRows={accountRows}
            onClose={() => setShowUpdatePerformance(false)}
            onSaved={() => {
              setShowUpdatePerformance(false);
              utils.performance.computeSummary.invalidate();
            }}
          />
        </SlidePanel>
      )}

      {canEdit && currentYear && (
        <SlidePanel
          isOpen={showUpdateBasis}
          onClose={() => setShowUpdateBasis(false)}
          title={`Update Basis (${currentYear})`}
        >
          <UpdateBasisForm
            currentYear={currentYear}
            accountRows={accountRows}
            onClose={() => setShowUpdateBasis(false)}
            onSaved={() => {
              setShowUpdateBasis(false);
              utils.performance.computeSummary.invalidate();
              utils.projection.readings.getTaxBuckets.invalidate();
              utils.settings.getDataFreshness.invalidate();
            }}
          />
        </SlidePanel>
      )}

      {!useCustomFilter && (
        <>
          <div className="mb-1 flex flex-wrap items-start justify-between gap-2">
            <CategoryTabs
              accountTypeCategories={accountTypeCategories}
              parentCategories={parentCategories}
              activeCategory={activeCategory}
              onCategoryChange={setActiveCategory}
              showBasis={showBasisColumn}
              onToggleBasis={() => setShowBasisColumn(!showBasisColumn)}
              showUnrealized={showUnrealizedColumn}
              onToggleUnrealized={() =>
                setShowUnrealizedColumn(!showUnrealizedColumn)
              }
              onlyBasis={onlyBasisColumn}
              onToggleOnlyBasis={() => setOnlyBasisColumn(!onlyBasisColumn)}
              retirementUnsplitYears={data.retirementUnsplitYears}
            />
            {canEdit && (
              <EditLockToggle
                locked={tableLocked}
                onToggle={toggleTableLock}
                className="mt-0.5 ml-auto"
              />
            )}
            <button
              onClick={() => setUseCustomFilter(true)}
              className="text-label border-surface-strong bg-surface-elevated text-faint hover:text-primary hover:bg-surface-strong rounded border px-2.5 py-1 whitespace-nowrap transition-colors"
              title="Switch to picking specific accounts and a custom year range, instead of a preset category"
            >
              Filter by Account &amp; Year →
            </button>
          </div>

          <PerformanceTable
            filtered={filtered}
            accountRows={accountRows}
            masterAccounts={masterAccounts}
            activeCategory={activeCategory}
            showBasis={showBasisColumn}
            showUnrealized={showUnrealizedColumn}
            onlyBasis={onlyBasisColumn}
            expandedYears={expandedYears}
            onToggleYear={(year) =>
              setExpandedYears((prev) => {
                const next = new Set(prev);
                if (next.has(year)) next.delete(year);
                else next.add(year);
                return next;
              })
            }
            editingCell={editingCell}
            editValue={editValue}
            onStartEdit={startEdit}
            onEditValueChange={setEditValue}
            onSaveEdit={saveEdit}
            onKeyDown={handleKeyDown}
            canEdit={canEdit && !tableLocked}
            onOpenNotes={canEdit ? (a) => setNotesAccountId(a.id) : undefined}
          />
        </>
      )}

      {useCustomFilter && (
        <FilteredPerformance
          data={data}
          annualRows={annualRows}
          masterAccounts={typedMasterAccounts}
          filter={filter}
          nowYear={nowYear}
          onBack={() => setUseCustomFilter(false)}
        />
      )}

      <RealizedVsAssumedCard />

      {pastEdit && (
        <PastYearEditDialog
          account={pastEdit.account}
          field={pastEdit.field}
          value={pastEdit.value}
          onClose={() => setPastEdit(null)}
          onSaved={() => {
            setPastEdit(null);
            void invalidateYearEnd();
          }}
        />
      )}
      {notesAccount ? (
        <AccountNotesDialog
          account={notesAccount}
          nothingTyped={annualRows.some(
            (r) => r.year === notesAccount.year && r.nothingTyped,
          )}
          onClose={() => setNotesAccountId(null)}
          onChanged={() => utils.performance.computeSummary.invalidate()}
        />
      ) : null}
      {closing && (
        <CloseYearWindow
          year={closing}
          annualRows={annualRows}
          accountRows={accountRows}
          onClose={() => setClosing(null)}
        />
      )}
    </div>
  );
}
