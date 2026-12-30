"use client";

/**
 * Tax Optimization: Roth-conversion explorer and withdrawal-strategy comparison, each
 * scoring many engine runs. Profile settings edit via the shared `ProfileSettingsBand` (active
 * Retirement Profile); `computeTaxProjection` feeds the IRMAA callout and brackets note.
 */
import { NotConfiguredNotice } from "@/components/ui/not-configured-notice";
import { useMemo, useState } from "react";
import { trpc } from "@/lib/trpc";
import { PageHeader } from "@/components/ui/page-header";
import { ViewNote } from "@/components/ui/view-note";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { EMPTY_PAGE_LINKS } from "@/lib/config/display-labels/empty-pages";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { useEffectiveProfileId } from "@/lib/hooks/use-effective-profile-id";
import { useActiveRetirementProfile } from "@/lib/hooks/use-active-retirement-profile";
import { ProfileSettingsBand } from "@/components/retirement/profile-settings-band";
import { Tabs, tabPanelProps } from "@/components/ui/tabs";
import { RothExplorer } from "@/components/tax-optimization/roth-explorer";
import { WithdrawalComparison } from "@/components/tax-optimization/withdrawal-comparison";
import { IrmaaCliffAlert } from "@/components/tax-optimization/irmaa-cliff-alert";
import { EngineWarnings } from "@/components/retirement-projection/engine-warnings";

type Tab = "conversions" | "strategies";

export function TaxOptimizationContent() {
  const admin = isAdmin(useUser());
  const [tab, setTab] = useState<Tab>("conversions");

  // --- Retirement Profile axis (same resolution as the Retirement page) ---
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

  const selection = useMemo(
    () =>
      effectiveRetirementProfileId != null
        ? { selection: { retirement: effectiveRetirementProfileId } }
        : {},
    [effectiveRetirementProfileId],
  );

  const utils = trpc.useUtils();

  // Settings / per-person settings for the Profile settings band, without the
  // engine run: the same query the Retirement page uses.
  const metaQuery = trpc.projection.getProjectionMetadata.useQuery(selection, {
    placeholderData: (prev) => prev,
  });
  const meta = metaQuery.data;

  const taxQuery = trpc.projection.computeTaxProjection.useQuery(selection, {
    placeholderData: (prev) => prev,
  });

  const bracketYear = taxQuery.data?.meta?.bracketsThroughYear ?? null;
  const rows = taxQuery.data?.rows ?? [];
  // The projection's setup notes, once for the page: its tools run the
  // same selection, so they'd repeat them.
  const notes =
    taxQuery.data && "notes" in taxQuery.data ? taxQuery.data.notes : [];

  if (queryPending([metaQuery, taxQuery])) {
    return (
      <QueryBoundary
        query={[metaQuery, taxQuery]}
        frame={(body) => (
          <div className="space-y-4">
            <PageHeader title="Roth & conversions" />
            {body}
          </div>
        )}
        fallback={
          <>
            <Skeleton className="h-24 w-full" />
            <Skeleton className="h-96 w-full" />
          </>
        }
      />
    );
  }

  if (taxQuery.data && "notConfigured" in taxQuery.data) {
    return (
      <div className="space-y-4">
        <PageHeader title="Roth & conversions" />
        <NotConfiguredNotice reason={taxQuery.data.notConfigured} />
      </div>
    );
  }

  if (!meta || !("settings" in meta) || rows.length === 0) {
    return (
      <div className="space-y-4">
        <PageHeader title="Roth & conversions" />
        <EmptyState
          message="No retirement projection yet."
          link={EMPTY_PAGE_LINKS.retirement}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Roth & conversions"
        subtitle="Roth-conversion timing and withdrawal-sequencing strategies that leave the most after-tax value, in today's dollars — modelled on your active Retirement Profile."
      >
        {bracketYear != null && (
          <span className="text-caption text-muted rounded border px-2 py-1">
            Tax brackets current through {bracketYear}
          </span>
        )}
      </PageHeader>
      <ViewNote text={VIEW_NOTES.plan} className="" />

      <ProfileSettingsBand
        settings={meta.settings}
        perPersonSettings={meta.perPersonSettings}
        profiles={retirementProfiles}
        activeProfileId={effectiveRetirementProfileId}
        onActivate={(id) => {
          setActiveRetirementId(id);
          utils.projection.invalidate();
        }}
        admin={admin}
      />

      <EngineWarnings warnings={notes} />
      <IrmaaCliffAlert rows={rows} />

      <div className="rounded-lg border">
        <div className="border-b px-3">
          <Tabs
            look="underline"
            id="tax-optimization"
            value={tab}
            onChange={setTab}
            tabs={[
              { value: "conversions", label: "Roth conversion explorer" },
              { value: "strategies", label: "Withdrawal-strategy comparison" },
            ]}
          />
        </div>
        <div className="p-3" {...tabPanelProps("tax-optimization", tab)}>
          {tab === "conversions" ? (
            <RothExplorer
              selection={selection}
              conversionsOn={meta.settings.enableRothConversions}
            />
          ) : (
            <WithdrawalComparison
              selection={selection}
              people={meta.perPersonSettings}
            />
          )}
        </div>
      </div>
    </div>
  );
}
