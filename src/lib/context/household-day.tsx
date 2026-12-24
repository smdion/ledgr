"use client";

import { createContext } from "react";
import { isValidTimeZone } from "@/lib/utils/time-zone";

/** The zone the server's date math runs in, read through `useToday`. Undefined outside the
 *  dashboard (sign-in): the browser's own zone. */
export const HouseholdZone = createContext<string | undefined>(undefined);

export function HouseholdZoneProvider({
  timeZone,
  children,
}: {
  timeZone: string;
  children: React.ReactNode;
}) {
  // A browser older than the server can lack its zone, and would throw on it.
  const known = isValidTimeZone(timeZone) ? timeZone : undefined;
  return <HouseholdZone value={known}>{children}</HouseholdZone>;
}
