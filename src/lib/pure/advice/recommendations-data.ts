/**
 * "Keep data current" recommendations — the data sources the freshness
 * check already flagged (lib/pure/sync/data-freshness.ts). Only maps fields: no
 * new staleness rule.
 */
import type { DataSourceStatus } from "@/lib/pure/sync/data-freshness";
import type { Recommendation } from "@/lib/pure/advice/recommendations";

export function recommendationsFromDataSources(
  statuses: readonly DataSourceStatus[],
  /** The source's display name (the budget sync is named by its service). */
  labelFor: (s: DataSourceStatus) => string,
): Recommendation[] {
  // "Tax data" is already "… data".
  const named = (s: DataSourceStatus) => {
    const label = labelFor(s);
    return /\bdata$/i.test(label) ? label : `${label} data`;
  };
  return statuses
    .filter((s) => s.needsAttention)
    .map((s) => ({
      id: `data:${s.source.key}`,
      area: "data" as const,
      urgency: "soon" as const,
      title: named(s),
      action: `Update ${named(s)}${s.reason ? ` — ${s.reason}` : ""}`,
      context:
        s.lastUpdated === null
          ? "Never updated"
          : `Last updated ${s.ageDays ?? "?"} day${s.ageDays === 1 ? "" : "s"} ago · ${s.source.rhythmLabel}`,
      impact: null,
      focus: s.source.focus,
      source: "ledgr" as const,
    }));
}

/** Nothing says how the household files (no setting, no Retirement
 *  Profile status): Ledgr works out no tax and no projection until it's
 *  set. `filingStatus` undefined = not loaded yet (no item). */
export function recommendationsFromFilingStatus(
  filingStatus: string | null | undefined,
): Recommendation[] {
  if (filingStatus !== null) return [];
  return [
    {
      id: "data:filingStatus",
      area: "data",
      urgency: "soon",
      title: "Filing status",
      action: "Set your tax filing status on the Taxes page",
      context:
        "Until you do, Ledgr shows no federal tax for the year and no Projection.",
      impact: null,
      focus: { topic: "filingStatus" },
      source: "ledgr",
    },
  ];
}

/** Someone's Social Security amount isn't entered (the plan settings reading's mark, null or
 *  undefined for no item). */
export function recommendationsFromSocialSecurity(
  mark: string | null | undefined,
): Recommendation[] {
  if (!mark) return [];
  return [
    {
      id: "data:socialSecurity",
      area: "data",
      urgency: "soon",
      title: "Social Security",
      action: "Enter the Social Security benefit from your ssa.gov statement",
      context: mark,
      impact: null,
      focus: { topic: "retirementProjection" },
      source: "ledgr",
    },
  ];
}
