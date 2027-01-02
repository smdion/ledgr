/**
 * The routes and households the screens baseline pins (screens.test.tsx).
 *
 * Routes: each page by the component its `page.tsx` renders. Loaded lazily,
 * so the test's mocks are in place first. Not here yet: tax-optimization,
 * benchmarks, milestones, recommendations, profiles and data-browser.
 */
import type { ComponentType } from "react";
import type { DashboardView } from "@/lib/config/dashboard-view";
import { SK_RETIREMENT_ADJUST_OPEN } from "@/lib/constants/settings-keys";

export interface ScreenRoute {
  /** The URL path. */
  route: string;
  /** The pin's file name under `__screens__/<household>/`. */
  file: string;
  load: () => Promise<ComponentType>;
  /** The setting of a closed panel, saved open first, so what it holds is read too. */
  opens?: string;
}

/** The Dashboard in a browser that picked `view`. */
async function dashboardIn(view: DashboardView): Promise<ComponentType> {
  const { DashboardContent } =
    await import("@/app/(dashboard)/dashboard-content");
  return function Dashboard() {
    return <DashboardContent savedView={view} />;
  };
}

export const SCREEN_ROUTES: ScreenRoute[] = [
  {
    route: "/ (Basic)",
    file: "dashboard-basic",
    load: () => dashboardIn("basic"),
  },
  {
    route: "/ (Advanced)",
    file: "dashboard",
    load: () => dashboardIn("advanced"),
  },
  {
    route: "/assets",
    file: "assets",
    load: async () =>
      (await import("@/app/(dashboard)/assets/assets-content")).AssetsContent,
  },
  {
    route: "/brokerage",
    file: "brokerage",
    load: async () =>
      (await import("@/app/(dashboard)/brokerage/brokerage-content"))
        .BrokerageContent,
  },
  {
    route: "/budget",
    file: "budget",
    load: async () =>
      (await import("@/app/(dashboard)/budget/budget-content")).BudgetContent,
  },
  {
    route: "/contributions",
    file: "contributions",
    load: async () =>
      (await import("@/app/(dashboard)/contributions/contributions-content"))
        .ContributionsContent,
  },
  {
    route: "/expenses",
    file: "expenses",
    load: async () =>
      (await import("@/app/(dashboard)/expenses/expenses-content"))
        .ExpensesContent,
  },
  {
    route: "/historical",
    file: "historical",
    load: async () =>
      (await import("@/app/(dashboard)/historical/historical-content"))
        .HistoricalContent,
  },
  {
    route: "/historical/compare",
    file: "historical-compare",
    load: async () =>
      (await import("@/app/(dashboard)/historical/compare/compare-content"))
        .CompareContent,
  },
  {
    route: "/house",
    file: "house",
    load: async () =>
      (await import("@/app/(dashboard)/house/house-content")).HouseContent,
  },
  {
    route: "/liabilities",
    file: "liabilities",
    load: async () =>
      (await import("@/app/(dashboard)/liabilities/liabilities-content"))
        .LiabilitiesContent,
  },
  {
    route: "/networth",
    file: "networth",
    load: async () =>
      (await import("@/app/(dashboard)/networth/networth-content"))
        .NetWorthContent,
  },
  {
    route: "/paycheck",
    file: "paycheck",
    load: async () =>
      (await import("@/app/(dashboard)/paycheck/paycheck-content"))
        .PaycheckContent,
  },
  {
    route: "/performance",
    file: "performance",
    load: async () =>
      (await import("@/app/(dashboard)/performance/performance-content"))
        .PerformanceContent,
  },
  {
    route: "/portfolio",
    file: "portfolio",
    load: async () =>
      (await import("@/app/(dashboard)/portfolio/portfolio-content"))
        .PortfolioContent,
  },
  {
    route: "/retirement",
    file: "retirement",
    load: async () =>
      (await import("@/app/(dashboard)/retirement/retirement-content"))
        .RetirementContent,
    opens: SK_RETIREMENT_ADJUST_OPEN,
  },
  {
    route: "/savings",
    file: "savings",
    load: async () =>
      (await import("@/app/(dashboard)/savings/savings-content"))
        .SavingsContent,
  },
  {
    route: "/settings",
    file: "settings",
    load: async () =>
      (await import("@/app/(dashboard)/settings/settings-content"))
        .SettingsContent,
  },
  {
    route: "/tax-buckets",
    file: "tax-buckets",
    load: async () =>
      (await import("@/app/(dashboard)/tax-buckets/tax-buckets-content"))
        .TaxBucketsContent,
  },
  {
    route: "/taxes",
    file: "taxes",
    load: async () =>
      (await import("@/app/(dashboard)/taxes/taxes-content")).TaxesContent,
  },
  {
    route: "/tools",
    file: "tools",
    load: async () =>
      (await import("@/app/(dashboard)/tools/tools-content")).ToolsContent,
  },
  {
    route: "/upkeep/utilities",
    file: "upkeep-utilities",
    load: async () =>
      (await import("@/app/(dashboard)/upkeep/utilities/utilities-content"))
        .UtilitiesContent,
  },
  {
    route: "/versions",
    file: "versions",
    load: async () =>
      (await import("@/app/(dashboard)/versions/versions-content"))
        .VersionsContent,
  },
];

/** Household keys (households.ts); screens.test.tsx says why these. */
export const SCREEN_HOUSEHOLDS = ["e2e-b", "ws-h2", "e2e-d"] as const;
