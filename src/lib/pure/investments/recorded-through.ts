/** The day this year's Performance figures are compared through. */
import type { PayCalendarDay } from "@/lib/utils/date";

/**
 * The day this year's recorded money runs to: the last Performance update, so the yearly comparison
 * scales the year beside it by the checks paid to that day (`ytdRatio`). An update from an
 * earlier year recorded none of this year's money, and there may be none at all: then it is today.
 */
export const recordedThrough = (
  updated: PayCalendarDay | null,
  asOf: PayCalendarDay,
): PayCalendarDay =>
  updated?.getFullYear() === asOf.getFullYear() ? updated : asOf;
