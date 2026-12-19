/**
 * The household's time zone (the `household_timezone` setting, else the container TZ):
 * sets `process.env.TZ`, so every server-side "today" and date-only boundary follows it.
 */
import { eq } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { log } from "@/lib/logger";
import { SK_HOUSEHOLD_TIMEZONE } from "@/lib/constants/settings-keys";
import type { Db } from "@/lib/db";
import { isValidTimeZone } from "@/lib/utils/time-zone";

// Next loads the server's start and its routes as separate module instances. The container's
// own zone sits on globalThis, read by whichever loads first, before a household zone applies.
declare global {
  var ledgrContainerTimeZone: { zone: string | undefined } | undefined;
}
globalThis.ledgrContainerTimeZone ??= { zone: process.env.TZ };
const containerTimeZone = globalThis.ledgrContainerTimeZone.zone;

/** Run server date math in `tz`; null/invalid falls back to the container's zone. */
export function applyHouseholdTimeZone(tz: unknown): void {
  const next = isValidTimeZone(tz) ? tz : containerTimeZone;
  if (process.env.TZ === next) return;
  if (next === undefined) delete process.env.TZ;
  else process.env.TZ = next;
  log("info", "household_timezone_applied", { timeZone: next ?? "UTC" });
}

/** Apply the saved household zone: at the server's start, and after a restore or import, which
 *  can replace the setting. Never throws; a zone that can't be read leaves the one in use. */
export async function loadHouseholdTimeZone(db: Db): Promise<void> {
  try {
    const [row] = await db
      .select({ value: schema.appSettings.value })
      .from(schema.appSettings)
      .where(eq(schema.appSettings.key, SK_HOUSEHOLD_TIMEZONE))
      .limit(1);
    applyHouseholdTimeZone(row?.value ?? null);
  } catch (e) {
    log("warn", "household_timezone_load_failed", {
      error: e instanceof Error ? e.message : String(e),
    });
  }
}
