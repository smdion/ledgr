/**
 * SimpleFIN's transaction window: the start a sync asks for, the accounts
 * that hold it back, and the warning for days it can't send any more.
 */
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { addDays } from "@/lib/utils/date";
import { formatDate } from "@/lib/utils/format";
import { MS_PER_DAY } from "@/lib/constants";
import {
  unsyncedWindowWarning,
  windowGapWarning,
} from "@/lib/config/display-labels";
import { countsAsFeed } from "./simplefin-feeds";

/** Re-request this many days before the last complete sync, so late-posting rows are caught. */
const WINDOW_OVERLAP_DAYS = 5;
/**
 * SimpleFIN keeps 90 days of transactions and an exact 90 can already be capped,
 * so ask for a day less; a smaller reported limit wins.
 */
export const DEFAULT_MAX_WINDOW_DAYS = 89;

/** Start of the transaction window to request: last success minus the overlap, at most `maxDays` back. */
export function transactionWindowStart(
  lastSyncedAt: Date | null,
  now: Date,
  maxDays: number = DEFAULT_MAX_WINDOW_DAYS,
): Date {
  const earliest = now.getTime() - maxDays * MS_PER_DAY;
  if (!lastSyncedAt) return new Date(earliest);
  return new Date(
    Math.max(
      earliest,
      lastSyncedAt.getTime() - WINDOW_OVERLAP_DAYS * MS_PER_DAY,
    ),
  );
}

/** The first day one feed's stored transactions reach. */
export function feedCoverageStart(feed: {
  /** As far back as the household's first sync asked. */
  householdStart: string;
  /** The day a sync after the first one first stored the feed; null for a feed in the first. */
  connectedLater: string | null;
  /** Its earliest stored transaction. */
  firstSent: string | null;
}): string {
  const { householdStart, connectedLater, firstSent } = feed;
  const asked =
    connectedLater === null
      ? householdStart
      : addDays(connectedLater, -WINDOW_OVERLAP_DAYS);
  // Older ones are stored when another feed was out and held the window back, or sent unasked.
  return firstSent !== null && firstSent < asked ? firstSent : asked;
}

type IncludedAccount = {
  id: number;
  externalAccountId: string;
  orgName: string;
  accountName: string;
  linkedPerformanceAccountId: number | null;
};

/** The included accounts out this sync whose transactions feed fills (counted
 *  feeds): in SimpleFIN's error list, or missing. Only they hold the window. */
export function outFeeds(
  included: readonly IncludedAccount[],
  response: { accountIdsWithErrors: readonly string[] },
  missing: readonly { id: number }[],
): IncludedAccount[] {
  return included.filter(
    (a) =>
      countsAsFeed({ ...a, isIncluded: true }) &&
      (response.accountIdsWithErrors.includes(a.externalAccountId) ||
        missing.some((m) => m.id === a.id)),
  );
}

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
