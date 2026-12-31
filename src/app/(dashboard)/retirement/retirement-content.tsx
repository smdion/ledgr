"use client";

/** Retirement readiness page (client content). The default-export Page in
 *  retirement/page.tsx is a thin server component that prefetches the most
 *  expensive query before rendering this. */

import { NotConfiguredNotice } from "@/components/ui/not-configured-notice";
import { useFocusedState } from "@/lib/hooks/use-focus";
import type { FocusStateValue } from "@/lib/config/focus-topics";
import { useState, type ComponentProps } from "react";
import { skipToken } from "@tanstack/react-query";
import type { DollarBasis } from "@/lib/config/enum-values";
import dynamic from "next/dynamic";
import { Skeleton, SkeletonChart } from "@/components/ui/skeleton";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { trpc, type RouterOutputs } from "@/lib/trpc";
import { useDebouncedValue } from "@/lib/hooks/use-debounced-value";
import { PageHeader } from "@/components/ui/page-header";
import { ViewNote } from "@/components/ui/view-note";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import { NoRetirementData } from "@/components/retirement/no-retirement-data";
import { Disclaimer } from "@/components/ui/disclaimer";
import { Callout } from "@/components/ui/callout";
import { usePersistedSetting } from "@/lib/hooks/use-persisted-setting";
import { useViewChoice } from "@/lib/hooks/use-view-choice";
import { useActiveRetirementProfile } from "@/lib/hooks/use-active-retirement-profile";
import { useEffectiveProfileId } from "@/lib/hooks/use-effective-profile-id";
import { usePlanEngineInput } from "@/lib/hooks/use-plan-engine-input";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { ProjectionCard } from "@/components/retirement-projection";
import { ProfileSettingsBand } from "@/components/retirement/profile-settings-band";
import { shownProfileName } from "@/components/retirement/profile-picker";
import {
  bandPeople,
  retirementAgesText,
} from "@/components/retirement/sections/helpers";
import { RETIREMENT_PAGE_PARENT } from "@/lib/config/retirement-page-view";
import { RetirementPageTabs } from "./retirement-page-tabs";
import { SnapshotPicker } from "./snapshot-picker";

// Code-split the recharts-heavy withdrawal comparison card. Loads on
// retirement page mount; ssr:false because
// Recharts isn't SSR-friendly.
const WithdrawalComparisonCard = dynamic(
  () =>
    import("@/components/retirement-projection/withdrawal-comparison").then(
      (m) => ({
        default: m.WithdrawalComparisonCard,
      }),
    ),
  { loading: () => <SkeletonChart />, ssr: false },
);
import { CardBoundary } from "@/components/dashboard/utils";
import { PlanHealthCard } from "@/components/retirement/plan-health";
import { PlanExclusions } from "@/components/retirement/plan-exclusions";
import { ProfileGrowthChips } from "@/components/growth/profile-growth-chips";
import { SK_RETIREMENT_COMPARISON_EXPANDED } from "@/lib/constants/settings-keys";
import { UNREADABLE_SNAPSHOT_NOTE } from "@/lib/config/display-labels/retirement-projection";
import { STRATEGY_COMPARISON_RUNNING } from "@/lib/config/display-labels/strategy-comparison";

/** The note for a saved snapshot pick that isn't an id: the run reads the latest. */
function UnreadableSnapshotNote({ shown }: { shown: boolean }) {
  if (!shown) return null;
  return (
    <Callout tone="warn" role="note" className="mb-2">
      {UNREADABLE_SNAPSHOT_NOTE}
    </Callout>
  );
}

/** The Profile panel, with the shown profile's Mix and Returns chips. */
function ProfileBand({
  growth,
  ...props
}: ComponentProps<typeof ProfileSettingsBand> &
  Pick<ComponentProps<typeof ProfileGrowthChips>, "growth">) {
  return (
    <ProfileSettingsBand {...props}>
      {(editable, profileId) => (
        <ProfileGrowthChips
          retirementProfileId={profileId}
          editable={editable}
          growth={growth}
        />
      )}
    </ProfileSettingsBand>
  );
}

/** The band's growth model, for its Mix chip. The page waits for its first load, so the band's
 *  chips are laid out once and the projection doesn't move. A failed load doesn't wait (no Mix
 *  chip); a profile switch keeps the last model shown until the new one loads. */
function useProfileBandGrowth(
  pageTab: FocusStateValue<"retirementTab">,
  data: RouterOutputs["projection"]["getProjectionMetadata"] | undefined,
) {
  const profileId =
    showsProfileBand(pageTab) && data && "settings" in data
      ? data.settings.profileId
      : null;
  return trpc.growthModel.get.useQuery(
    profileId == null ? skipToken : { retirementProfileId: profileId },
    { placeholderData: (prev) => prev },
  );
}

/** The projection, with the page's saved settings in its Adjust panel. When the projection fails
 *  to render, they still show under the error card; a change to its inputs (`resetKeys`) tries
 *  again. */
function ProjectionWithProfile({
  resetKeys,
  ...props
}: ComponentProps<typeof ProjectionCard> & { resetKeys: readonly unknown[] }) {
  return (
    <CardBoundary
      title="Retirement Projection"
      afterFallback={props.savedSettings}
      resetKeys={resetKeys}
    >
      <ProjectionCard {...props} />
    </CardBoundary>
  );
}

/** The tabs that show the Profile panel (and the projection). */
function showsProfileBand(pageTab: FocusStateValue<"retirementTab">) {
  return pageTab !== "planHealth" && pageTab !== "comparison";
}

export function RetirementContent() {
  const admin = isAdmin(useUser());
  const utils = trpc.useUtils();
  // Links to Projection Health or a projection year open their tab.
  const [pageTab, setPageTab] = useFocusedState("retirementTab", "projection");
  const [dollarMode, setDollarMode] = useState<DollarBasis>("real");
  // The active Retirement Profile; the band's picker and the header set it.
  const [activeRetirementId, setActiveRetirementId] =
    useActiveRetirementProfile();
  const retirementProfilesQuery =
    trpc.retirement.retirementProfiles.list.useQuery();
  const retirementProfiles = retirementProfilesQuery.data ?? [];
  const { profileId: effectiveRetirementProfileId } = useEffectiveProfileId(
    "retirement",
    {
      validIds: retirementProfiles.map((p) => p.id),
      localSelection: null,
      activeProfileId: activeRetirementId,
    },
  );
  // Projection input from usePlanEngineInput, shared with the dashboard so both
  // read the same cached runs. Retirement-budget editors live on the Retirement
  // Profile tab; the snapshot picker below writes its setting.
  const plan = usePlanEngineInput();
  const {
    contributionProfileId: effectiveContributionProfileId,
    salaryProfileId: effectiveSalaryProfileId,
    snapshotId,
  } = plan.ids;
  const [, setSnapshotId] = usePersistedSetting<number | null>(
    "retirement_snapshot_id",
    null,
  );
  const snapshotTotalsQuery = trpc.netWorth.listSnapshotTotals.useQuery();
  const snapshots = snapshotTotalsQuery.data ?? [];
  const baseInput = plan.input;
  const debouncedEngineInput = useDebouncedValue(baseInput, 600);
  const queryEnabled = plan.ready && debouncedEngineInput === baseInput;
  const projectionQuery = trpc.projection.getProjectionMetadata.useQuery(
    debouncedEngineInput,
    // Ready, and the debounce has caught up with it — the debounced value
    // can still be the input from before settings loaded.
    { placeholderData: (prev) => prev, enabled: queryEnabled },
  );
  const { data, isFetching } = projectionQuery;
  const bandGrowth = useProfileBandGrowth(pageTab, data);
  // A disabled query reports isLoading false: waiting to run is loading too.
  const isLoading =
    projectionQuery.isLoading || (!queryEnabled && !projectionQuery.data);
  const [comparisonExpanded, setComparisonExpanded] = useViewChoice<boolean>(
    SK_RETIREMENT_COMPARISON_EXPANDED,
    false,
  );
  const comparisonQuery = trpc.projection.computeStrategyComparison.useQuery(
    baseInput,
    {
      enabled:
        plan.ready &&
        (comparisonExpanded || pageTab === "comparison") &&
        !isLoading &&
        !isFetching,
      placeholderData: (prev) => prev,
    },
  );
  const comparisonReady = !queryPending(comparisonQuery);
  const { data: comparison } = comparisonQuery;

  // Waiting on the input or the band shows the skeleton; a failed input shows.
  const bandPending = bandGrowth.isLoading;
  if (isLoading || bandPending || queryPending([projectionQuery, plan.gate])) {
    return (
      <QueryBoundary
        query={[projectionQuery, plan.gate]}
        what="retirement data"
        fallback={
          <div className="space-y-4">
            <Skeleton className="h-8 w-1/3" />
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <SkeletonChart height={128} />
              <SkeletonChart height={128} />
              <SkeletonChart height={128} />
            </div>
          </div>
        }
      />
    );
  }

  if (!data || !("settings" in data)) {
    return (
      <div>
        <PageHeader title="Retirement Projection" />
        <NoRetirementData />
      </div>
    );
  }

  const { settings, people: peopleLookup, perPersonSettings } = data;
  const accProfileSummary = data.budgetProfileSummaries.find(
    (p: { id: number; isActive: boolean }) =>
      data.accumulationBudgetProfileId
        ? p.id === data.accumulationBudgetProfileId
        : p.isActive,
  );
  const accColumnLabel =
    accProfileSummary?.columnLabels?.[data.accumulationBudgetColumn]; // columnLabels is stored jsonb, typed by $type only: kept guarded.
  const snapshotPicker = (
    <SnapshotPicker
      snapshots={snapshots}
      snapshotId={snapshotId}
      setSnapshotId={setSnapshotId}
      admin={admin}
    />
  );

  return (
    <div>
      <div className="print:hidden">
        <PageHeader
          title="Retirement Projection"
          subtitle={
            accColumnLabel ? `Budget scenario: ${accColumnLabel}` : undefined
          }
        />
        <ViewNote text={VIEW_NOTES.plan} />
      </div>

      <RetirementPageTabs
        pageTab={pageTab}
        setPageTab={setPageTab}
        setComparisonExpanded={setComparisonExpanded}
      />

      <UnreadableSnapshotNote shown={plan.snapshotUnreadable} />
      {!showsProfileBand(pageTab) && (
        <div className="mb-3 empty:hidden">{snapshotPicker}</div>
      )}

      {isFetching && (
        <div className="text-faint mb-2 animate-pulse text-xs">
          Updating projection...
        </div>
      )}

      {pageTab === "planHealth" ? (
        /* Projection Health tab: callouts on the plan's state and assumptions. */
        <PlanHealthCard
          callouts={data.planHealth.callouts}
          returnRates={data.returnRateSummary.schedule}
          projectionInput={debouncedEngineInput}
        />
      ) : pageTab === "comparison" ? (
        /* Strategy Comparison tab — rendered directly, no collapsible */
        comparisonReady && comparison && "retirementAge" in comparison ? (
          <WithdrawalComparisonCard
            comparison={comparison}
            dollarMode={dollarMode}
            people={perPersonSettings}
            onDollarModeChange={setDollarMode}
            annualInflation={parseFloat(settings.annualInflation)}
            analyzerInput={baseInput}
          />
        ) : comparisonReady &&
          comparison &&
          "notConfigured" in comparison &&
          comparison.notConfigured ? (
          <div className="p-4">
            <NotConfiguredNotice reason={comparison.notConfigured} />
          </div>
        ) : (
          <div className="p-4">
            <QueryBoundary
              query={comparisonQuery}
              what="the strategy comparison"
              fallback={
                <div className="space-y-2">
                  <p role="status" className="text-muted text-sm">
                    {STRATEGY_COMPARISON_RUNNING}
                  </p>
                  <Skeleton className="h-4 w-2/3" />
                  <Skeleton className="h-4 w-1/2" />
                  <Skeleton className="h-4 w-3/4" />
                </div>
              }
            />
          </div>
        )
      ) : (
        <>
          <ProjectionWithProfile
            resetKeys={[data, snapshotId, dollarMode]}
            savedSettings={
              <div className="space-y-4">
                {snapshotPicker}
                <ProfileBand
                  settings={settings}
                  perPersonSettings={perPersonSettings}
                  profiles={retirementProfiles}
                  activeProfileId={effectiveRetirementProfileId}
                  onActivate={(id) => {
                    setActiveRetirementId(id);
                    utils.projection.invalidate();
                  }}
                  admin={admin}
                  growth={bandGrowth}
                />
              </div>
            }
            savedPicks={{
              profile: shownProfileName(retirementProfiles, settings.profileId),
              retire: retirementAgesText(
                bandPeople(settings, perPersonSettings),
              ),
              snapshot:
                snapshots.find((s) => s.id === snapshotId)?.date ?? null,
            }}
            people={peopleLookup}
            parentCategoryFilter={RETIREMENT_PAGE_PARENT}
            contributionProfileId={effectiveContributionProfileId ?? undefined}
            salaryProfileId={effectiveSalaryProfileId ?? undefined}
            retirementProfileId={effectiveRetirementProfileId ?? undefined}
            snapshotId={snapshotId ?? undefined}
            dollarMode={dollarMode}
            onDollarModeChange={setDollarMode}
          />
          <PlanExclusions />
        </>
      )}
      {/* Projection Health's card carries its own. */}
      {pageTab !== "planHealth" && <Disclaimer className="mt-3" />}
    </div>
  );
}
