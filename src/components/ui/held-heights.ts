/** Each loading part's height in px once loaded, at 1280 px wide on the seeded demo household.
 *  A part holds it while it loads, so what sits below it stays put. page-vitals reports each
 *  marked part's loaded height beside it (scripts/perf/page-vitals.ts, "Held parts"). */
export const HELD_HEIGHT_PX = {
  dashboardTopRow: 445,
  dashboardSavingsGoals: 99,
  dashboardLivingCosts: 99,
  dashboardContributions: 120,
  dashboardRetirement: 511,
  retirementSimulationBar: 187,
  retirementToolbar: 282,
} as const;

export type HeldPart = keyof typeof HELD_HEIGHT_PX;

/** The attributes that mark a part's loaded element for page-vitals' "Held parts" report. */
export function heldMarker(part: HeldPart) {
  return { "data-held": part, "data-held-px": HELD_HEIGHT_PX[part] };
}
