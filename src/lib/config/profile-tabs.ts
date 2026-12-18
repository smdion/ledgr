/** Profiles page tabs, in dependency order (Salary → Contributions → the
 *  Budget, on its own page → Savings; Retirement and What-If consume them).
 *  The tab is in the URL: /profiles?tab=<key>. */
export const PROFILE_TABS = [
  { key: "salary", label: "Salary" },
  { key: "contributions", label: "Contributions" },
  { key: "savings", label: "Savings" },
  { key: "retirement", label: "Retirement" },
  { key: "whatif", label: "What-If" },
  { key: "plans", label: "Plans" },
] as const;

/** Where a Retirement Profile's settings are, as text names the place:
 *  "Profiles → Retirement", by the tab's own label. */
export const RETIREMENT_PROFILE_PLACE = `Profiles → ${PROFILE_TABS.find((t) => t.key === "retirement")!.label}`;

export type ProfileTabKey = (typeof PROFILE_TABS)[number]["key"];

export const profilesHref = (tab: ProfileTabKey) => `/profiles?tab=${tab}`;
