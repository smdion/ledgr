import { safeDivide } from "@/lib/utils/math";

type SnapshotTotal = { date: string; total: number };

/** The highest total of any snapshot, and how far the latest is below it, in dollars and as a
 *  share of it. A balance, not a gain: money put in counts. Null with no snapshot. */
export function portfolioPeak(
  snapshots: readonly SnapshotTotal[],
): { peak: SnapshotTotal; below: number; belowShare: number } | null {
  const [first, ...rest] = snapshots;
  if (!first) return null;
  // YYYY-MM-DD strings sort as dates.
  const latest = rest.reduce((a, b) => (b.date > a.date ? b : a), first);
  const peak = rest.reduce((a, b) => (b.total > a.total ? b : a), first);
  const below = peak.total - latest.total;
  return { peak, below, belowShare: safeDivide(below, peak.total, 0) };
}
