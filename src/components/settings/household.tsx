"use client";

/** Settings → General → Household: the household's time zone. */
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { trpc } from "@/lib/trpc";
import { usePersistedSetting } from "@/lib/hooks/use-persisted-setting";
import { SK_HOUSEHOLD_TIMEZONE } from "@/lib/constants/settings-keys";

export function HouseholdSettings() {
  const router = useRouter();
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
    <div>
      <h3 className="text-primary mb-1 text-sm font-semibold">Household</h3>
      <p className="text-muted mb-3 text-xs">
        Settings that apply to everyone using this Ledgr.
      </p>
      <div className="divide-subtle divide-y rounded-lg border">
        <div className="flex items-center justify-between gap-4 px-3 py-3">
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
          <select
            className="bg-surface-primary text-secondary rounded border px-2 py-1 text-sm"
            value={timeZone ?? ""}
            onChange={(e) => setTimeZone(e.target.value || null)}
            aria-label="Household time zone"
          >
            <option value="">Not set (server default, usually UTC)</option>
            {zones.map((z) => (
              <option key={z} value={z}>
                {z}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}
