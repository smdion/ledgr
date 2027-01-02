"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { PageHeader } from "@/components/ui/page-header";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { trpc } from "@/lib/trpc";
import { JOIN_REFRESH } from "@/lib/refresh-after-save";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { Callout } from "@/components/ui/callout";
import { TextAction } from "@/components/ui/text-action";
import { remedyText } from "@/lib/config/display-labels/remedy";
import { FINISH_SETUP } from "@/lib/config/display-labels/dashboard";
import {
  DASHBOARD_VIEWS,
  type DashboardView,
} from "@/lib/config/dashboard-view";
import { useDashboardView } from "@/lib/hooks/use-dashboard-view";

// Each view is its own chunk with its own queries: only the picked one loads.
const BasicDashboard = dynamic(() =>
  import("@/components/dashboard/basic/basic-dashboard").then(
    (m) => m.BasicDashboard,
  ),
);
const AdvancedDashboard = dynamic(() =>
  import("@/components/dashboard/advanced-dashboard").then(
    (m) => m.AdvancedDashboard,
  ),
);

/**
 * Dashboard client content: the onboarding wizard, the switch between the two views, and the
 * picked view; page.tsx is the server component that prefetches and reads the pick.
 */
export function DashboardContent({
  savedView,
}: {
  savedView: DashboardView | null;
}) {
  const utils = trpc.useUtils();
  const { data: onboarding } = trpc.settings.getOnboardingStatus.useQuery();
  // Every setup step saves admin-only, so only an admin sees the wizard.
  const user = useUser();
  // Setup reads as complete once a person is saved, before the wizard shows its answer.
  const [showingSetup, setShowingSetup] = useState(false);
  const setupUnfinished =
    showingSetup || (onboarding !== undefined && !onboarding.complete);
  const [view, pickView] = useDashboardView(savedView);

  return (
    <div>
      {setupUnfinished &&
        (isAdmin(user) ? (
          <OnboardingWizard
            onSaveStart={() => setShowingSetup(true)}
            onComplete={async () => {
              await utils.settings.invalidate(
                undefined,
                undefined,
                JOIN_REFRESH,
              );
              setShowingSetup(false);
            }}
          />
        ) : (
          <Callout tone="info" className="mb-3">
            {remedyText(FINISH_SETUP, false)}
          </Callout>
        ))}
      <PageHeader title="Dashboard" subtitle="Financial overview" inline>
        {/* A click on the shown view counts as a pick too: it puts the first visit's note away. */}
        <SegmentedControl
          ariaLabel="Dashboard view"
          options={DASHBOARD_VIEWS}
          value={view ?? "basic"}
          onChange={pickView}
          reselect
        />
      </PageHeader>
      {view === null && !setupUnfinished && (
        <Callout
          tone="info"
          role="note"
          title="This is the new Basic view."
          className="mb-3"
        >
          It has the main answers. Every card you had is in Advanced.{" "}
          <span className="whitespace-nowrap">
            <TextAction tone="link" onClick={() => pickView("advanced")}>
              Use Advanced
            </TextAction>
            {" · "}
            <TextAction tone="link" onClick={() => pickView("basic")}>
              Keep Basic
            </TextAction>
          </span>
        </Callout>
      )}
      {view === "advanced" ? <AdvancedDashboard /> : <BasicDashboard />}
    </div>
  );
}
