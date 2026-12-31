"use client";

import React, { useState, useMemo, useCallback, useId } from "react";
import { Modal } from "@/components/ui/modal";
import { Button, IconButton } from "@/components/ui/button";
import { TextAction } from "@/components/ui/text-action";
import {
  PoolDistributionEditor,
  type FundAllocation,
} from "./pool-distribution-editor";
import { formatCurrency } from "@/lib/utils/format";
import { sumBy } from "@/lib/utils/math";
import { type GoalProjection } from "./types";
import { monthKey } from "@/lib/pure/savings/savings-projection";
import { monthKey as fullMonthKey } from "@/lib/utils/date-keys";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function formatMonthDate(d: Date) {
  return fullMonthKey(d);
}

interface MonthOverrideModalProps {
  monthDate: Date;
  monthDates: Date[];
  goalProjections: GoalProjection[];
  pool: number;
  onUpsertMonth: (params: {
    monthDate: string;
    allocations: { goalId: number; amount: number }[];
  }) => void;
  onUpsertMonthRange: (params: {
    startMonth: string;
    endMonth: string | null;
    monthDates: string[];
    allocations: { goalId: number; amount: number }[];
  }) => void;
  onDeleteMonthOverrides: (monthDates: string[]) => void;
  onClose: () => void;
}

export function MonthOverrideModal({
  monthDate,
  monthDates,
  goalProjections,
  pool,
  onUpsertMonth,
  onUpsertMonthRange,
  onDeleteMonthOverrides,
  onClose,
}: MonthOverrideModalProps) {
  const titleId = useId();
  const monthIndex = monthDates.findIndex(
    (d) => monthKey(d) === monthKey(monthDate),
  );

  // Build initial fund allocations from current projections for this month
  const initialFunds = useMemo<FundAllocation[]>(() => {
    return goalProjections.map((gp, i) => ({
      goalId: gp.goalId,
      name: gp.name,
      defaultAmount: gp.monthlyAllocation,
      amount:
        monthIndex >= 0
          ? gp.monthlyAllocations[monthIndex]!
          : gp.monthlyAllocation,
      colorIndex: i,
    }));
  }, [goalProjections, monthIndex]);

  const [funds, setFunds] = useState<FundAllocation[]>(initialFunds);
  const [localPool, setLocalPool] = useState(pool);
  const [pendingApply, setPendingApply] = useState(false);
  const [pendingFillForward, setPendingFillForward] = useState(false);
  const [showAddFunds, setShowAddFunds] = useState(false);

  // Which funds are shown in the editor — start with funds that have non-zero allocations
  const [visibleFundIds, setVisibleFundIds] = useState<Set<number>>(() => {
    const activeIds = new Set(
      initialFunds.filter((f) => f.amount > 0).map((f) => f.goalId),
    );
    // If nothing is active, show everything so the modal isn't empty
    return activeIds.size > 0
      ? activeIds
      : new Set(initialFunds.map((f) => f.goalId));
  });

  const visibleFunds = funds.filter((f) => visibleFundIds.has(f.goalId));
  const hiddenFunds = funds.filter((f) => !visibleFundIds.has(f.goalId));

  const total = sumBy(visibleFunds, (f) => f.amount);
  const isOverAllocated = total > localPool + 1;
  const isUnderAllocated = total < localPool - 1;

  // Wrap setters to clear confirmation state on any allocation/pool change.
  // PoolDistributionEditor receives only the visible subset, so merge updates back
  // into the full funds array (hidden funds retain their values unchanged).
  const handleFundsChange = useCallback((updatedVisible: FundAllocation[]) => {
    setFunds((prev) =>
      prev.map((f) => {
        const updated = updatedVisible.find((u) => u.goalId === f.goalId);
        return updated ?? f;
      }),
    );
    setPendingApply(false);
    setPendingFillForward(false);
  }, []);

  const handlePoolChange = useCallback((newPool: number) => {
    setLocalPool(newPool);
    setPendingApply(false);
    setPendingFillForward(false);
  }, []);

  const hasChanges = visibleFunds.some(
    (f) =>
      Math.abs(
        f.amount -
          (monthIndex >= 0
            ? goalProjections.find((gp) => gp.goalId === f.goalId)!
                .monthlyAllocations[monthIndex]!
            : f.defaultAmount),
      ) >= 0.01,
  );

  const doApply = useCallback(() => {
    const md = formatMonthDate(monthDate);
    const allocations = funds
      .filter((f) => Math.abs(f.amount - f.defaultAmount) >= 0.01)
      .map((f) => ({ goalId: f.goalId, amount: f.amount }));

    if (allocations.length === 0) {
      onDeleteMonthOverrides([md]);
    } else {
      onUpsertMonth({ monthDate: md, allocations });
    }
    onClose();
  }, [funds, monthDate, onUpsertMonth, onDeleteMonthOverrides, onClose]);

  const doFillForward = useCallback(() => {
    const startMd = formatMonthDate(monthDate);
    const allMds = monthDates.map((d) => formatMonthDate(d));
    const allocations = funds
      .filter((f) => Math.abs(f.amount - f.defaultAmount) >= 0.01)
      .map((f) => ({ goalId: f.goalId, amount: f.amount }));

    if (allocations.length === 0) {
      onDeleteMonthOverrides(allMds.filter((m) => m >= startMd));
    } else {
      onUpsertMonthRange({
        startMonth: startMd,
        endMonth: null,
        monthDates: allMds,
        allocations,
      });
    }
    onClose();
  }, [
    funds,
    monthDate,
    monthDates,
    onUpsertMonthRange,
    onDeleteMonthOverrides,
    onClose,
  ]);

  const handleApply = useCallback(() => {
    if (isOverAllocated) return;
    if (isUnderAllocated && !pendingApply) {
      setPendingApply(true);
      return;
    }
    doApply();
  }, [isOverAllocated, isUnderAllocated, pendingApply, doApply]);

  const handleFillForward = useCallback(() => {
    if (isOverAllocated) return;
    if (isUnderAllocated && !pendingFillForward) {
      setPendingFillForward(true);
      return;
    }
    doFillForward();
  }, [isOverAllocated, isUnderAllocated, pendingFillForward, doFillForward]);

  const handleReset = useCallback(() => {
    const md = formatMonthDate(monthDate);
    onDeleteMonthOverrides([md]);
    onClose();
  }, [monthDate, onDeleteMonthOverrides, onClose]);

  const handleResetForward = useCallback(() => {
    const startMd = formatMonthDate(monthDate);
    const allMds = monthDates.map((d) => formatMonthDate(d));
    onDeleteMonthOverrides(allMds.filter((m) => m >= startMd));
    onClose();
  }, [monthDate, monthDates, onDeleteMonthOverrides, onClose]);

  // Check if any month from here forward has overrides
  const hasOverridesFromHere = useMemo(() => {
    if (monthIndex < 0) return false;
    return goalProjections.some((gp) =>
      gp.hasOverride.slice(monthIndex).some(Boolean),
    );
  }, [goalProjections, monthIndex]);

  // Check if this specific month has overrides
  const thisMonthHasOverrides = useMemo(() => {
    if (monthIndex < 0) return false;
    return goalProjections.some((gp) => gp.hasOverride[monthIndex]);
  }, [goalProjections, monthIndex]);

  const monthLabel = `${MONTH_NAMES[monthDate.getMonth()]} 1, ${monthDate.getFullYear()}`;

  return (
    <Modal
      onClose={onClose}
      labelledBy={titleId}
      closeOnBackdrop={false}
      gutter
      className="bg-surface-primary flex max-h-[90vh] w-full max-w-lg flex-col rounded-xl border shadow-2xl"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b px-5 py-4">
        <div>
          <h2 id={titleId} className="text-primary text-base font-semibold">
            Edit Month &mdash; {monthLabel}
          </h2>
          <p className="text-muted mt-0.5 text-xs">
            Distribute the savings pool across funds. Allocations can be less
            than the pool — any unallocated amount is treated as going
            elsewhere.
          </p>
        </div>
        <IconButton onClick={onClose} aria-label="Close">
          &times;
        </IconButton>
      </div>

      {/* Body — scrollable */}
      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <PoolDistributionEditor
          pool={localPool}
          funds={visibleFunds}
          onChange={handleFundsChange}
          poolEditable
          onPoolChange={handlePoolChange}
        />

        {/* Hidden (zero-allocation) funds — expandable */}
        {hiddenFunds.length > 0 && (
          <div>
            <button
              onClick={() => setShowAddFunds((v) => !v)}
              className="text-muted hover:text-secondary flex items-center gap-1 text-xs transition-colors"
            >
              <span>{showAddFunds ? "▾" : "▸"}</span>
              <span>
                {showAddFunds ? "Hide" : "Add fund"} ({hiddenFunds.length} with
                $0 allocation)
              </span>
            </button>

            {showAddFunds && (
              <div className="mt-2 space-y-1.5 pl-1">
                {hiddenFunds.map((f) => (
                  <div
                    key={f.goalId}
                    className="border-strong flex items-center justify-between rounded-lg border border-dashed px-3 py-2"
                  >
                    <span className="text-muted text-sm">{f.name}</span>
                    <TextAction
                      tone="link"
                      onClick={() => {
                        setVisibleFundIds(
                          (prev) => new Set([...prev, f.goalId]),
                        );
                        setShowAddFunds(false);
                      }}
                    >
                      + Add
                    </TextAction>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer */}
      <div className="flex flex-col gap-2 border-t px-5 py-3">
        {/* Under-allocation confirmation panel */}
        {(pendingApply || pendingFillForward) && (
          <div className="bg-surface-elevated border-strong flex flex-col gap-2 rounded-lg border border-l-2 border-l-amber-500 px-3 py-2.5">
            <p className="text-secondary text-xs">
              <span className="font-semibold text-amber-400">
                {formatCurrency(localPool - total)}
              </span>{" "}
              of the {formatCurrency(localPool)}/mo pool is unallocated.{" "}
              {pendingFillForward
                ? `Fill forward will apply this to all months from ${monthLabel} onward.`
                : `This applies to ${monthLabel} only.`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => {
                  setPendingApply(false);
                  setPendingFillForward(false);
                }}
              >
                Go back
              </Button>
              <Button
                size="sm"
                onClick={pendingFillForward ? doFillForward : doApply}
              >
                {pendingFillForward ? "Fill forward anyway" : "Apply anyway"}
              </Button>
            </div>
          </div>
        )}

        {/* Reset row */}
        <div className="flex items-center gap-3">
          <TextAction
            tone="danger"
            onClick={handleReset}
            disabled={!thisMonthHasOverrides}
            title="Remove this month's changes"
          >
            Reset this month
          </TextAction>
          <TextAction
            tone="danger"
            onClick={handleResetForward}
            disabled={!hasOverridesFromHere}
            title="Remove the changes from this month on"
          >
            Reset this month forward
          </TextAction>
        </div>
        {/* Action row */}
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="secondary"
            size="sm"
            onClick={handleFillForward}
            disabled={isOverAllocated || !hasChanges}
            title="Apply this distribution from this month to the end of projections"
          >
            Fill forward
          </Button>
          <Button
            size="sm"
            onClick={handleApply}
            disabled={isOverAllocated || !hasChanges}
          >
            Apply this month
          </Button>
        </div>
      </div>
    </Modal>
  );
}
