/** The Dashboard's two views. */
export const DASHBOARD_VIEWS = [
  { value: "basic", label: "Basic" },
  { value: "advanced", label: "Advanced" },
] as const;

export type DashboardView = (typeof DASHBOARD_VIEWS)[number]["value"];

/** This browser's pick. A cookie, as privacy mode is, so the server draws the picked view in the
 *  first HTML: the other view never flashes, and its queries never start. */
export const DASHBOARD_VIEW_COOKIE = "ledgr-dashboard-view";

/** The view a cookie's value names; null before this browser has picked. */
export const dashboardViewOf = (
  stored: string | undefined,
): DashboardView | null =>
  DASHBOARD_VIEWS.find((v) => v.value === stored)?.value ?? null;
