"use client";

/**
 * Settings → Reference Data → IRS Limits: the assumed growth of contribution limits in years past
 * the newest tax year entered (one projection assumption, not a published per-year figure).
 */
import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { InlineEdit } from "@/components/ui/inline-edit";
import { formatPercent } from "@/lib/utils/format";
import { rateNumberToStore } from "@/lib/utils/match-rate";
import { IRS_LIMIT_GROWTH_RATE_MAX } from "@/lib/constants";
import { SK_IRS_LIMIT_GROWTH_RATE } from "@/lib/constants/settings-keys";

/** Sanity bounds for the editable IRS-limit growth rate. Also enforced
 *  server-side (`readIrsLimitGrowthRate` clamps on read). */
const IRS_GROWTH_MIN = 0;
const IRS_GROWTH_MAX = IRS_LIMIT_GROWTH_RATE_MAX;

/** Shown while no rate is set: the limits then rise with the plan's inflation. */
const PLAN_INFLATION_LABEL = "Plan's inflation";

export function IrsLimitGrowthSetting() {
  const admin = isAdmin(useUser());
  const utils = trpc.useUtils();
  const { data: appSettings } = trpc.settings.appSettings.list.useQuery();
  const upsertSetting = trpc.settings.appSettings.upsert.useMutation({
    onSuccess: () => {
      utils.settings.appSettings.list.invalidate();
      // This value feeds every projection — refetch them so /retirement
      // reflects the new rate without a hard reload.
      utils.projection.invalidate();
      utils.retirement.invalidate();
      setError(null);
    },
  });
  const [error, setError] = useState<string | null>(null);
  const row = appSettings?.find((s) => s.key === SK_IRS_LIMIT_GROWTH_RATE);
  const rate =
    row && Number.isFinite(Number(row.value)) ? Number(row.value) : null;

  const handleSave = (rawPercent: string) => {
    // A cleared field deletes the row, so the plan's inflation applies. `upsert` with null deletes.
    if (rawPercent.trim() === "") {
      setError(null);
      if (row)
        upsertSetting.mutate({ key: SK_IRS_LIMIT_GROWTH_RATE, value: null });
      return;
    }
    const pct = parseFloat(rawPercent);
    if (isNaN(pct)) {
      setError("Enter a number");
      return;
    }
    const next = rateNumberToStore(pct);
    if (next < IRS_GROWTH_MIN || next > IRS_GROWTH_MAX) {
      setError(
        `Must be between ${IRS_GROWTH_MIN * 100}% and ${IRS_GROWTH_MAX * 100}%`,
      );
      return;
    }
    setError(null);
    upsertSetting.mutate({ key: SK_IRS_LIMIT_GROWTH_RATE, value: next });
  };

  return (
    <div className="border-subtle bg-surface-sunken mt-6 rounded-lg border p-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div className="text-secondary text-sm font-medium">
            Growth in future years
          </div>
          <div className="text-faint text-xs">
            Projections past the newest year above assume these limits rise this
            much each year (a planning assumption, not a published figure).
            Unset, they rise with the plan&apos;s inflation.
          </div>
        </div>
        <div className="flex flex-col items-end gap-0.5 whitespace-nowrap">
          <div className="flex items-center gap-2">
            {admin ? (
              <InlineEdit
                value={
                  rate === null
                    ? ""
                    : (rate * 100).toFixed(2).replace(/\.?0+$/, "")
                }
                onSave={handleSave}
                formatDisplay={(v) =>
                  v === ""
                    ? PLAN_INFLATION_LABEL
                    : formatPercent(parseFloat(v) / 100, 1)
                }
              />
            ) : (
              <span className="text-primary text-sm">
                {rate === null ? PLAN_INFLATION_LABEL : formatPercent(rate, 1)}
              </span>
            )}
            {!row && <span className="text-faint text-xs">(default)</span>}
          </div>
          {error && <span className="text-xs text-red-600">{error}</span>}
        </div>
      </div>
    </div>
  );
}
