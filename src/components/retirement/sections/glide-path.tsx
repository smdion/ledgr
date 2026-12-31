/**
 * Growth rate panel: the profile's Now/At-Retirement/Post-Retirement/Avg rates plus a
 * darker-is-higher gradient bar. Renders nothing when `returnRateSummary` is null.
 */
"use client";

import { HelpTip } from "@/components/ui/help-tip";
import { retirementRatesText } from "@/lib/config/display-labels/growth-choice";
import { GLIDE_PATH_TIP } from "@/lib/config/display-labels/retirement-help";
import { RunBadge } from "../run-badge";
import { formatPercent } from "@/lib/utils/format";
import { glidePathHsl } from "@/lib/utils/colors";
import {
  rateStretches,
  type RateStretch,
} from "@/lib/pure/simulation/return-rate-breakpoints";
import type { ReturnRateSummary, Settings } from "./types";

type Props = {
  returnRateSummary: ReturnRateSummary;
  settings: Pick<Settings, "endAge">;
};

export function GlidePathSection({ returnRateSummary, settings }: Props) {
  const stretches = rateStretches(
    returnRateSummary.schedule.map((r) => [r.age, r.rate] as const),
    returnRateSummary.currentAge,
    settings.endAge,
  );
  const lastRate = stretches.at(-1)?.rate;
  return (
    <div className="bg-surface-sunken rounded-lg p-3">
      <div className="mb-2 flex items-center gap-2">
        <h4 className="text-label text-muted font-semibold tracking-wider uppercase">
          Growth rate
        </h4>
        <span className="text-caption text-faint">by age</span>
        <HelpTip text={GLIDE_PATH_TIP} />
        <RunBadge both />
        <div className="flex-1 border-t" />
      </div>
      <div className="mb-2 grid grid-cols-2 gap-x-4 text-sm @xl:grid-cols-4">
        <div>
          <span className="text-muted">Now</span>
          <div className="font-medium text-blue-600">
            {returnRateSummary.currentRate != null
              ? formatPercent(returnRateSummary.currentRate, 1)
              : "—"}
          </div>
        </div>
        <div>
          <span className="text-muted">At Retirement</span>
          <div className="font-medium text-blue-600">
            {returnRateSummary.retirementRate != null
              ? formatPercent(returnRateSummary.retirementRate, 1)
              : "—"}
          </div>
        </div>
        <div>
          <span className="text-muted">Post-Retirement</span>
          <div className="font-medium text-blue-600">
            {retirementRatesText(returnRateSummary.postRetirementRates) ?? "—"}
          </div>
        </div>
        <div>
          <span className="text-muted">Avg (Accumulation)</span>
          <div className="font-medium text-blue-600">
            {returnRateSummary.avgAccumulation != null
              ? formatPercent(returnRateSummary.avgAccumulation, 1)
              : "—"}
          </div>
        </div>
      </div>
      {/* Glide path bar: today's age to the plan's end. */}
      <div className="text-caption text-faint flex items-center gap-2">
        <span>{returnRateSummary.currentAge}</span>
        <div className="bg-surface-strong flex h-2.5 flex-1 overflow-hidden rounded-full">
          {renderGlidePathBar(stretches)}
        </div>
        <span>{settings.endAge}</span>
      </div>
      <div className="text-caption text-faint mt-0.5 flex justify-between px-6">
        <span>
          {returnRateSummary.currentRate != null
            ? formatPercent(returnRateSummary.currentRate, 1)
            : "—"}
        </span>
        <span>darker = higher growth rate</span>
        <span>{lastRate != null ? formatPercent(lastRate, 1) : "—"}</span>
      </div>
    </div>
  );
}

/** The glide path's bar: a shaded segment per rate, as wide as the years it lasts. */
function renderGlidePathBar(stretches: RateStretch[]) {
  const rates = stretches.map((s) => s.rate);
  const minRate = Math.min(...rates);
  const range = Math.max(...rates) - minRate || 1;
  return stretches.map((s) => {
    const ages =
      s.fromAge === s.toAge
        ? `Age ${s.fromAge}`
        : `Ages ${s.fromAge}–${s.toAge}`;
    return (
      <div
        key={s.fromAge}
        className="basis-0 transition-all"
        style={{
          flexGrow: s.toAge - s.fromAge + 1,
          backgroundColor: glidePathHsl((s.rate - minRate) / range),
        }}
        title={`${ages}: ${formatPercent(s.rate, 1)}`}
      />
    );
  });
}
