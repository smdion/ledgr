"use client";

import { trpc } from "@/lib/trpc";
import { toast } from "@/lib/hooks/use-toast";
import { formatCurrency } from "@/lib/utils/format";
import { HelpTip } from "@/components/ui/help-tip";
import { Badge } from "@/components/ui/badge";
import { FormError } from "@/components/ui/form-error";
import { confirm } from "@/components/ui/confirm-dialog";
import { TextAction } from "@/components/ui/text-action";
import { queryPending } from "@/components/ui/query-boundary";
import { promptNewBudgetProfile } from "@/components/budget/prompt-new-budget-profile";
import { useBudgetProfileMutations } from "@/components/budget/use-budget-profile-mutations";
import { hasPermission, useUser } from "@/lib/context/user-context";
import { useBudgetProfilesList } from "@/lib/hooks/use-budget-profiles-list";
import { useDraftCommit } from "@/lib/hooks/use-draft-commit";
import { ProfileListRow, ProfileSidebarHeader } from "../profile-sidebar";
import { ProfileTabLayout, ProfileTabPending } from "../profile-tab-layout";
import { ProfileTotals, renderStoredTotal } from "./savings-allocation-totals";

/** The two stored fields of a goal's allocation a row edits. */
type AllocationField = "allocationPercent" | "monthlyContribution";

/**
 * Savings allocations owned per budget profile (no shared default), using the
 * page's viewed budget profile; rename, duplicate and delete are on the Budget
 * page. Values resolve server-side like computeSummary/pushContributionsToApi.
 */
export function SavingsAllocationPanel({
  canEdit,
  locked,
  viewingProfileId,
  onSelectProfile,
  onActivateProfile,
  livePoolEstimate,
  livePoolColumnLabel,
  sandbox,
  onLocalChange,
}: {
  canEdit: boolean;
  /** From the page's tab-bar padlock (EDIT_LOCK_KEYS.profileEditLocked); the
   *  What-If sandbox passes `false`. */
  locked: boolean;
  viewingProfileId: number | null;
  onSelectProfile: (id: number) => void;
  /** Sets the given budget profile as globally active, for a person with the
   *  `budget` permission. */
  onActivateProfile?: (id: number) => void;
  /** Take-home minus budgeted expenses for the active mode right now: the
   *  live pool goals draw from (vs. the stored per-goal snapshot). Null until
   *  budget data loads. */
  livePoolEstimate?: number | null;
  /** Which budget mode/column livePoolEstimate was computed for, e.g. "Standard". */
  livePoolColumnLabel?: string;
  /**
   * What-If preview: the "ACTIVE" badge gets a `?` tip (it marks the real active
   * profile), and with `onLocalChange` edits call it instead of the upsert.
   */
  sandbox?: boolean;
  /** See `sandbox` above. Called with the parsed allocationPercent/
   *  monthlyContribution instead of persisting to the database. Only takes
   *  effect when `sandbox` is also true. */
  onLocalChange?: (
    goalId: number,
    field: AllocationField,
    value: number | null,
  ) => void;
}) {
  const profilesQuery = useBudgetProfilesList();
  const { data: profiles } = profilesQuery;
  const { data: summaries } =
    trpc.savings.goalProfileAllocations.listSummaries.useQuery();
  const { createProfile } = useBudgetProfileMutations();
  // Creating and activating write Budget Profiles, so they need the `budget`
  // permission, which a person who can edit savings can lack.
  const canEditProfiles = hasPermission(useUser(), "budget") && !sandbox;

  if (queryPending(profilesQuery))
    return <ProfileTabPending query={profilesQuery} what="Budget Profiles" />;
  if (!profiles || profiles.length === 0) return null;

  const summaryByProfile = new Map(summaries?.map((s) => [s.profileId, s]));
  const activeProfile = profiles.find((p) => p.isActive);
  const viewedId = viewingProfileId ?? activeProfile?.id ?? null;
  const viewed = profiles.find((p) => p.id === viewedId);
  const activate = canEditProfiles ? onActivateProfile : undefined;
  const createAndView = (name: string) =>
    createProfile.mutate(
      { name },
      { onSuccess: (created) => onSelectProfile(created.id) },
    );

  return (
    <ProfileTabLayout
      profileName={viewed?.name}
      activeProfileName={activeProfile?.name}
      isViewingNonActive={viewedId !== activeProfile?.id}
      onActivate={activate && viewed ? () => activate(viewed.id) : undefined}
      help="Each Budget Profile funds the goals its own way: changing a % or $ here never changes another profile. Use the Savings page to pull in new pay or update % from live income."
      list={
        <div className="space-y-1.5">
          <ProfileSidebarHeader
            help="Savings allocations follow your Budget Profiles. Rename, duplicate or delete one on the Budget page. 'Unspent' is take-home pay minus that profile's own budgeted spending and its savings allocations. Take-home comes from your active Salary and Contribution Profiles (and the active Plan's, if any). A weighted profile blends spending across its columns. For the one column you're viewing, see the Live pool line."
            onCreate={
              canEditProfiles
                ? () => promptNewBudgetProfile(createAndView)
                : undefined
            }
          />
          {profiles.map((p) => {
            const summary = summaryByProfile.get(p.id);
            return (
              <ProfileListRow
                key={p.id}
                name={p.name}
                isSelected={viewedId === p.id}
                isActive={p.isActive}
                onSelect={() => onSelectProfile(p.id)}
                onActivate={activate ? () => activate(p.id) : undefined}
                badges={
                  sandbox && (
                    <SandboxBadges
                      isActive={p.isActive}
                      isViewed={viewedId === p.id}
                    />
                  )
                }
                meta={
                  summary && <ProfileTotals profile={p} summary={summary} />
                }
              />
            );
          })}
        </div>
      }
    >
      {viewedId !== null ? (
        <SavingsAllocationTable
          profileId={viewedId}
          profileName={viewed?.name}
          canEdit={canEdit}
          locked={locked}
          livePoolEstimate={livePoolEstimate}
          livePoolColumnLabel={livePoolColumnLabel}
          sandbox={sandbox}
          onLocalChange={onLocalChange}
        />
      ) : (
        <div className="text-faint text-xs">Select a profile.</div>
      )}
    </ProfileTabLayout>
  );
}

/** What-If's row marks: what "ACTIVE" means there, and the profile it shows. */
function SandboxBadges({
  isActive,
  isViewed,
}: {
  isActive: boolean;
  isViewed: boolean;
}) {
  return (
    <>
      {isActive && (
        <HelpTip text="This is your household's actual active budget profile — not necessarily the one this What-If preview is showing below." />
      )}
      {isViewed && (
        <Badge
          color="blue"
          title="The profile this What-If view is currently showing"
          className="shrink-0"
        >
          VIEWING
        </Badge>
      )}
    </>
  );
}

function SavingsAllocationTable({
  profileId,
  profileName,
  canEdit,
  locked,
  livePoolEstimate,
  livePoolColumnLabel,
  sandbox,
  onLocalChange,
}: {
  profileId: number;
  profileName: string | undefined;
  canEdit: boolean;
  locked: boolean;
  livePoolEstimate?: number | null;
  livePoolColumnLabel?: string;
  sandbox?: boolean;
  onLocalChange?: (
    goalId: number,
    field: AllocationField,
    value: number | null,
  ) => void;
}) {
  const utils = trpc.useUtils();
  const { data: rows, isLoading } =
    trpc.savings.goalProfileAllocations.list.useQuery({ profileId });

  const {
    drafts: rawDrafts,
    setDraft: setRawDraft,
    clearDraft: clearRawDraft,
  } = useDraftCommit();

  const invalidate = () => {
    utils.savings.invalidate();
    utils.budget.computeProfileTotals.invalidate();
  };

  const upsert = trpc.savings.goalProfileAllocations.upsert.useMutation({
    onSuccess: invalidate,
    onError: (err) => toast.error(err.message || "Failed to save allocation"),
  });
  const resetAllToZero =
    trpc.savings.goalProfileAllocations.resetAllToZero.useMutation({
      onSuccess: invalidate,
      onError: (err) =>
        toast.error(err.message || "Failed to reset allocations"),
    });

  if (isLoading) {
    return <div className="bg-surface-elevated h-32 animate-pulse rounded" />;
  }

  if (!rows || rows.length === 0) {
    return (
      <p className="text-caption text-faint px-2 py-3 italic">
        No active savings goals to allocate.
      </p>
    );
  }

  // Drafts are a flat Record, so each row's two fields key as
  // "{goalId}:{field}"; commit() reads/clears both for the one upsert.
  const draftKey = (goalId: number, field: AllocationField) =>
    `${goalId}:${field}`;

  const draftFor = (goalId: number, field: AllocationField, fallback: string) =>
    rawDrafts[draftKey(goalId, field)] ?? fallback;

  const setDraft = (goalId: number, field: AllocationField, value: string) =>
    setRawDraft(draftKey(goalId, field), value);

  const commit = (
    goalId: number,
    resolvedPercent: number | null,
    resolvedMonthly: number,
  ) => {
    const percentKey = draftKey(goalId, "allocationPercent");
    const monthlyKey = draftKey(goalId, "monthlyContribution");
    if (!(percentKey in rawDrafts) && !(monthlyKey in rawDrafts)) return;
    const percentStr = (rawDrafts[percentKey] ?? "").trim();
    const monthlyStr = (rawDrafts[monthlyKey] ?? "").trim();
    const allocationPercent =
      percentStr === "" ? resolvedPercent : parseFloat(percentStr);
    const monthlyContribution =
      monthlyStr === "" ? resolvedMonthly : parseFloat(monthlyStr);
    if (
      (allocationPercent !== null && isNaN(allocationPercent)) ||
      isNaN(monthlyContribution)
    ) {
      return;
    }
    if (sandbox && onLocalChange) {
      // Sandbox mode: redirect the write to the caller's own local state
      // instead of persisting — only the field the user actually touched,
      // so an untouched field doesn't get re-sent as a no-op "change".
      if (percentStr !== "")
        onLocalChange(goalId, "allocationPercent", allocationPercent);
      if (monthlyStr !== "")
        onLocalChange(goalId, "monthlyContribution", monthlyContribution);
    } else {
      upsert.mutate({
        goalId,
        profileId,
        allocationPercent,
        monthlyContribution,
      });
    }
    clearRawDraft(percentKey);
    clearRawDraft(monthlyKey);
  };

  return (
    <div>
      <div className="text-caption text-muted mb-3 flex items-center gap-2">
        {livePoolEstimate != null && (
          <>
            <span>
              Live pool{livePoolColumnLabel ? ` (${livePoolColumnLabel})` : ""}:{" "}
              <span className="text-secondary font-semibold">
                {formatCurrency(livePoolEstimate)}
                <span className="text-faint font-normal">/mo</span>
              </span>
            </span>
            {renderStoredTotal(livePoolEstimate, rows)}
            <HelpTip text="Live pool is take-home pay minus budgeted expenses for the active column, right now. The %/$ table below is what's stored per goal for this profile. The Savings page's Pull In New Pay recalculates it." />
          </>
        )}
        {!sandbox && canEdit && !locked && (
          <TextAction
            tone="muted"
            className="ml-auto"
            onClick={async () => {
              if (
                await confirm(
                  `Reset every goal's allocation to $0 for "${profileName ?? "this profile"}"?`,
                  "Reset to $0",
                )
              )
                resetAllToZero.mutate({ profileId });
            }}
          >
            Reset all to zero
          </TextAction>
        )}
      </div>

      <FormError
        error={upsert.error}
        prefix="Failed to save"
        className="mb-2"
      />

      <table className="w-full border-collapse text-xs">
        <thead>
          <tr className="border-strong border-b-2">
            <th className="text-muted py-2 pr-3 pl-4 text-left font-medium">
              Goal
            </th>
            <th className="text-muted w-24 px-3 py-2 text-right font-medium">
              Allocation %
            </th>
            <th className="text-muted w-28 px-3 py-2 text-right font-medium">
              Monthly $
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, rowIndex) => (
            <tr
              key={r.goalId}
              className={`border-subtle border-b transition-colors hover:bg-blue-50/60 ${
                rowIndex % 2 === 1
                  ? "bg-surface-sunken/60"
                  : "bg-surface-primary"
              }`}
            >
              <td className="text-secondary py-1.5 pr-3 pl-4">
                {r.name}
                {r.isEmergencyFund && (
                  <span className="text-micro text-faint ml-1">(e-fund)</span>
                )}
              </td>
              <td className="px-3 py-1.5 text-right">
                {!canEdit || locked ? (
                  <span className="text-secondary font-mono">
                    {r.allocationPercent != null
                      ? `${Math.round(r.allocationPercent * 100) / 100}%`
                      : "—"}
                  </span>
                ) : (
                  <input
                    aria-label={`${r.name} allocation percent`}
                    type="number"
                    value={draftFor(
                      r.goalId,
                      "allocationPercent",
                      r.allocationPercent != null
                        ? String(Math.round(r.allocationPercent * 100) / 100)
                        : "",
                    )}
                    onChange={(e) =>
                      setDraft(r.goalId, "allocationPercent", e.target.value)
                    }
                    onBlur={() =>
                      commit(
                        r.goalId,
                        r.allocationPercent,
                        r.monthlyContribution,
                      )
                    }
                    placeholder="—"
                    className="bg-surface-primary text-secondary w-16 rounded border px-1.5 py-0.5 text-right text-xs"
                  />
                )}
              </td>
              <td className="px-3 py-1.5 text-right">
                {!canEdit || locked ? (
                  <span className="text-secondary font-mono">
                    {formatCurrency(r.monthlyContribution)}
                  </span>
                ) : (
                  <input
                    aria-label={`${r.name} monthly contribution`}
                    type="number"
                    value={draftFor(
                      r.goalId,
                      "monthlyContribution",
                      String(r.monthlyContribution),
                    )}
                    onChange={(e) =>
                      setDraft(r.goalId, "monthlyContribution", e.target.value)
                    }
                    onBlur={() =>
                      commit(
                        r.goalId,
                        r.allocationPercent,
                        r.monthlyContribution,
                      )
                    }
                    className="bg-surface-primary text-secondary w-20 rounded border px-1.5 py-0.5 text-right text-xs"
                  />
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
