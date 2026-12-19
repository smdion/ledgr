"use client";

import { useContext, useMemo } from "react";
import { HouseholdZone } from "@/lib/context/household-day";
import { calendarDayIn } from "@/lib/utils/calendar-date";
import { parseLocalDateOnly } from "@/lib/utils/date";

/**
 * The household's calendar day, at midnight in the browser's zone: local getters and
 * `calendarDateOf` read the server's "today", whatever zone the browser is in. The same Date
 * until the day changes. An instant (a save stamp, an elapsed time) is `new Date()`.
 */
export function useToday(): Date {
  const day = calendarDayIn(new Date(), useContext(HouseholdZone));
  return useMemo(() => parseLocalDateOnly(day), [day]);
}
