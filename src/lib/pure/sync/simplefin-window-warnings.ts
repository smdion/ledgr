/** The warning for days SimpleFIN can't send any more. Apart from the window's dates: the engine
 *  reads those, and none of this wording. */
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { formatDate } from "@/lib/utils/format";
import { MS_PER_DAY } from "@/lib/constants";
import {
  unsyncedWindowWarning,
  windowGapWarning,
} from "@/lib/config/display-labels";
import { WINDOW_OVERLAP_DAYS } from "./simplefin-window";

/**
 * When the window starts after the days the last complete sync left to fetch
 * (a partly fetched first one included): one warning per feed out this sync,
 * or one naming only the days when none is out.
 */
export function windowGapWarnings(
  lastSyncedAt: Date | null,
  windowStart: Date,
  out: readonly { orgName: string; accountName: string }[],
): string[] {
  if (!lastSyncedAt) return [];
  const wanted = lastSyncedAt.getTime() - WINDOW_OVERLAP_DAYS * MS_PER_DAY;
  if (wanted >= windowStart.getTime()) return [];
  const from = formatDate(calendarDateOf(new Date(wanted)), "medium");
  const through = formatDate(
    calendarDateOf(new Date(windowStart.getTime() - 1)),
    "medium",
  );
  if (out.length === 0) return [unsyncedWindowWarning(from, through)];
  return out.map((a) =>
    windowGapWarning(`${a.orgName} ${a.accountName}`.trim(), from, through),
  );
}
