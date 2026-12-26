"use client";

/** Settings → General → Household: the household's time zone. */
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { trpc } from "@/lib/trpc";
import { usePersistedSetting } from "@/lib/hooks/use-persisted-setting";
import { SK_HOUSEHOLD_TIMEZONE } from "@/lib/constants/settings-keys";
import { Card } from "@/components/ui/card";
import { isAdmin, useUser } from "@/lib/context/user-context";

const NOT_SET = "Not set (server default, usually UTC)";

export function HouseholdSettings() {
  const router = useRouter();
  const canEdit = isAdmin(useUser()); // the zone's save is admin-only
  const upsert = trpc.settings.appSettings.upsert.useMutation();
  const [timeZone, setTimeZone] = usePersistedSetting<string | null>(
    SK_HOUSEHOLD_TIMEZONE,
    null,
    {
      writeVia: async (value) => {
        await upsert.mutateAsync({ key: SK_HOUSEHOLD_TIMEZONE, value });
        // The layout sends the server's zone to every page's "today" (`useToday`).
        router.refresh();
      },
    },
  );
  const zones = useMemo(() => Intl.supportedValuesOf("timeZone"), []);
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <Card
      title="Household"
      titleAs="h2"
      subtitle="Settings that apply to everyone using this Ledgr."
    >
      <div className="divide-subtle divide-y">
        <div className="flex items-center justify-between gap-4 py-3">
          <div>
            <div className="text-primary text-sm font-medium">Time zone</div>
            <div className="text-muted mt-0.5 text-xs">
              What &ldquo;today&rdquo; means for the server: year-end snapshots,
              paycheck and budget dates, and daily syncs.
              {timeZone !== browserZone && (
                <> This browser is on {browserZone}.</>
              )}
            </div>
          </div>
          {canEdit ? (
            <select
              className="bg-surface-primary text-secondary rounded border px-2 py-1 text-sm"
              value={timeZone ?? ""}
              onChange={(e) => setTimeZone(e.target.value || null)}
              aria-label="Household time zone"
            >
              <option value="">{NOT_SET}</option>
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          ) : (
            <span className="text-secondary text-sm">
              {timeZone ?? NOT_SET}
            </span>
          )}
        </div>
      </div>
    </Card>
  );
}
