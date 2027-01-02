/**
 * Dashboard server page: prefetches the onboarding status (no input, so the key matches the
 * client's). The cards fetch on the client: their inputs come from client-resolved profiles.
 */

import { cookies } from "next/headers";
import { HydrationBoundary } from "@tanstack/react-query";
import {
  DASHBOARD_VIEW_COOKIE,
  dashboardViewOf,
} from "@/lib/config/dashboard-view";
import { prefetchForPage } from "@/server/trpc-server";
import { DashboardContent } from "./dashboard-content";

export default async function DashboardPage() {
  const dehydratedState = await prefetchForPage(async (helpers) => {
    await helpers.settings.getOnboardingStatus
      .prefetch()
      .catch(() => undefined);
  });
  const savedView = dashboardViewOf(
    (await cookies()).get(DASHBOARD_VIEW_COOKIE)?.value,
  );

  return (
    <HydrationBoundary state={dehydratedState}>
      <DashboardContent savedView={savedView} />
    </HydrationBoundary>
  );
}
