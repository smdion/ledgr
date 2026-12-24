"use client";

/**
 * Fills in an unset household time zone from an admin's (non-UTC) browser, so
 * server date math runs on the household's days. Settings → General → Household
 * changes it after that. Silent on failure (demo / read-only).
 */
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { SK_HOUSEHOLD_TIMEZONE } from "@/lib/constants/settings-keys";

export function useHouseholdTimeZoneDefault(): void {
  const admin = isAdmin(useUser());
  const { data: settings } = trpc.settings.appSettings.list.useQuery(
    undefined,
    { staleTime: 60_000, enabled: admin },
  );
  const router = useRouter();
  // The layout sends the server's zone to every page's "today" (`useToday`).
  const upsert = trpc.settings.appSettings.upsert.useMutation({
    onSuccess: () => router.refresh(),
  });
  const tried = useRef(false);
  useEffect(() => {
    if (!admin || !settings || tried.current) return;
    if (settings.some((s) => s.key === SK_HOUSEHOLD_TIMEZONE)) return;
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    // A UTC browser is usually a headless or server one (screenshots, CI),
    // and unset already means UTC — leave it for a real browser to fill.
    if (!zone || zone === "UTC" || zone === "Etc/UTC") return;
    tried.current = true;
    upsert.mutate({ key: SK_HOUSEHOLD_TIMEZONE, value: zone });
  }, [admin, settings, upsert]);
}
