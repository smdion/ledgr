"use client";

/**
 * Presentational budget summary bar above the grid: profile name, API badge,
 * column, total and action buttons. Reads BudgetPageContext; no queries/mutations.
 */

import { weightedYear } from "@/lib/pure/budget/weighted-year";
import { currencyOrDash, formatCurrency } from "@/lib/utils/format";
import { FormError } from "@/components/ui/form-error";
import { useBudgetPageContext } from "./budget-page-context";
import {
  computeTotalSinking,
  computeUnallocated,
} from "@/lib/pure/budget/summary-rows";
import { ProfileViewingBadge } from "./profile-viewing-badge";
import { signColour } from "./budget-summary-looks";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  noSyncProfileNote,
  staleSyncLinkNote,
  syncTip,
} from "@/lib/config/display-labels";
import { canTakeStep, useUser } from "@/lib/context/user-context";
import type { ColumnResult, PayrollBreakdown, SinkingFundLine } from "./types";

type Props = {
  // Profile display data (not in context — changes when viewing non-active)
  profileDisplay: {
    profileName: string | null | undefined;
    activeProfileName: string | null | undefined;
    isViewingNonActive: boolean;
    onActivate?: () => void;
  };
  // Column display data (not in context — derived from server query result)
  columnDisplay: {
    isWeighted: boolean;
    columnMonths: number[] | null;
    allColumnResults: ColumnResult[] | null | undefined;
    payroll: PayrollBreakdown | null;
    sinkingFunds: SinkingFundLine[];
  };
  // Mutation errors (structural shape for FormError)
  syncErrors: {
    saveError: { message: string } | null;
    pullError: { message: string } | null;
    pushError: { message: string } | null;
  };
  // Sync action state + callbacks
  syncActions: {
    isPulling: boolean;
    isPushing: boolean;
    onPullFromApi: () => void;
    onOpenPushPreview: () => void;
  };
  unsavedCount: number;
  onToggleModeManager: () => void;
  isSavingBatch: boolean;
};

/** The badge naming the budget app and column this profile syncs; amber,
 *  with the note, while the link names a deleted profile. */
function SyncBadge({
  apiService,
  column,
  stale,
}: {
  apiService: string;
  column: string | undefined;
  stale: boolean;
}) {
  const canTake = canTakeStep(useUser());
  return (
    <Badge
      color={stale ? "amber" : "blue"}
      case="normal"
      title={stale ? staleSyncLinkNote(canTake) : undefined}
    >
      ⇄ {apiService.toUpperCase()} → {column ?? "Unknown"}
    </Badge>
  );
}

/** Why this profile shows no sync buttons: the link names another profile, or none is chosen,
 *  so the sync uses the active profile. */
function SyncLinkNote({ linked }: { linked: boolean }) {
  const canTake = canTakeStep(useUser());
  return linked ? (
    <span
      className="text-caption text-amber-600"
      title="Sync buttons are only available on the API-linked profile"
    >
      Sync: linked to another profile
    </span>
  ) : (
    <span
      className="text-caption text-muted"
      title={noSyncProfileNote(canTake)}
    >
      Sync: no profile chosen (uses the active profile)
    </span>
  );
}

/** Pull from and Push to the budget app this profile syncs. */
function SyncButtons({
  apiService,
  cols,
  apiLinkedColumnIndex,
  syncActions,
}: {
  apiService: string;
  cols: string[];
  apiLinkedColumnIndex: number | null;
  syncActions: Props["syncActions"];
}) {
  const { isPulling, isPushing, onPullFromApi, onOpenPushPreview } =
    syncActions;
  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="xs"
        onClick={onPullFromApi}
        disabled={isPulling}
        title={syncTip("pull", apiService, cols, apiLinkedColumnIndex)}
      >
        {isPulling ? "Pulling…" : `Pull from ${apiService.toUpperCase()}`}
      </Button>
      <Button
        type="button"
        variant="secondary"
        size="xs"
        onClick={onOpenPushPreview}
        disabled={isPushing}
        title={syncTip("push", apiService, cols, apiLinkedColumnIndex)}
      >
        {isPushing ? "Pushing…" : `Push to ${apiService.toUpperCase()}`}
      </Button>
    </>
  );
}

export function BudgetSummaryBar({
  profileDisplay,
  columnDisplay,
  syncErrors,
  syncActions,
  unsavedCount,
  onToggleModeManager,
  isSavingBatch,
}: Props) {
  const {
    profileId,
    cols,
    activeColumn,
    apiService,
    apiSyncedProfile,
    apiLinkedColumnIndex,
    canEdit,
    editMode,
  } = useBudgetPageContext();
  const synced = apiSyncedProfile?.id === profileId ? apiSyncedProfile : null;
  const { profileName, activeProfileName, isViewingNonActive, onActivate } =
    profileDisplay;
  const { isWeighted, columnMonths, allColumnResults, payroll, sinkingFunds } =
    columnDisplay;
  const totalSinking = computeTotalSinking(sinkingFunds);
  const activeResult = allColumnResults?.[activeColumn];
  const showsUnallocated = activeResult !== undefined && !isWeighted;
  // With no pay entered there is nothing to take the budget from.
  const unallocated =
    showsUnallocated && payroll
      ? computeUnallocated(
          payroll.netMonthly,
          activeResult.totalMonthly,
          totalSinking,
        )
      : null;
  const { saveError, pullError, pushError } = syncErrors;
  return (
    <div className="bg-surface-sunken mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg px-4 py-3">
      <div className="flex flex-wrap items-center gap-3 sm:gap-6">
        <div className="flex items-center gap-2">
          <ProfileViewingBadge
            profileName={profileName}
            activeProfileName={activeProfileName}
            isViewingNonActive={isViewingNonActive}
            onActivate={canEdit ? onActivate : undefined}
          />
          {apiService && synced && (
            <SyncBadge
              apiService={apiService}
              column={cols[apiLinkedColumnIndex ?? -1]}
              stale={synced.stale}
            />
          )}
        </div>
        <div className="flex items-center gap-4 text-xs">
          {cols.length > 0 && !isWeighted && (
            <span className="text-faint">
              Column:{" "}
              <span className="text-secondary font-medium">
                {cols[activeColumn] ?? cols[0]}
              </span>
            </span>
          )}
          {isWeighted && (
            <span className="text-faint">
              Weighted{" "}
              <span className="text-caption">
                ({columnMonths?.map((m, i) => `${m}mo ${cols[i]}`).join(" +")})
              </span>
            </span>
          )}
          {showsUnallocated && (
            <span
              className="text-faint"
              title="Take-home pay minus budgeted expenses minus sinking funds — what's left unassigned this month"
            >
              Unallocated:{" "}
              <span
                className={`font-medium ${unallocated === null ? "" : signColour(unallocated)}`}
              >
                {currencyOrDash(unallocated)}
                {unallocated !== null && (
                  <span className="text-caption font-normal">/mo</span>
                )}
              </span>
            </span>
          )}
          {allColumnResults && (
            <span
              className="text-faint"
              title="Budgeted spending + savings allocations, annualized"
            >
              Total spending + savings:{" "}
              <span className="text-secondary font-semibold">
                {formatCurrency(
                  (isWeighted && columnMonths
                    ? weightedYear(
                        allColumnResults.map((r) => r.totalMonthly),
                        columnMonths,
                      )
                    : (allColumnResults[activeColumn]?.totalMonthly ?? 0) *
                      12) +
                    totalSinking * 12,
                )}
                <span className="text-caption text-faint font-normal">/yr</span>
              </span>
            </span>
          )}
        </div>
      </div>
      <div className="flex items-center gap-2">
        {canEdit && editMode && unsavedCount > 0 && (
          <span className="text-xs text-amber-600">
            {unsavedCount} unsaved change
            {unsavedCount !== 1 ? "s" : ""}
          </span>
        )}
        {saveError && <FormError error={saveError} prefix="Save failed" />}
        {pullError && <FormError error={pullError} prefix="Pull failed" />}
        {pushError && <FormError error={pushError} prefix="Push failed" />}
        {canEdit && (
          <Button
            type="button"
            variant="secondary"
            size="xs"
            onClick={onToggleModeManager}
          >
            Manage Columns
          </Button>
        )}
        {canEdit && apiService != null && synced && (
          <SyncButtons
            apiService={apiService}
            cols={cols}
            apiLinkedColumnIndex={apiLinkedColumnIndex}
            syncActions={syncActions}
          />
        )}
        {canEdit && apiService != null && !synced && (
          <SyncLinkNote linked={apiSyncedProfile !== null} />
        )}
        {isSavingBatch && (
          <span className="text-caption text-muted">Saving…</span>
        )}
      </div>
    </div>
  );
}
