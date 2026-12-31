import type { SimulationInputs } from "./mc-simulation-types";
import { formatPercent } from "@/lib/utils/format";
import { Callout } from "@/components/ui/callout";
import {
  BLENDED_RETURN_TILE,
  growthRateToday,
  YOUR_RATE_NOTE,
} from "@/lib/config/display-labels/simulation";
import { SIMULATION_BANDS } from "@/lib/config/display-labels/simulation-runs";
import { SIMULATION_RUN_SETTINGS_LABELS } from "@/lib/config/display-labels/simulation-run-settings";
export type AssumptionsOverviewProps = {
  activeOverrides: string[];
  fanBandRange: "off" | "p25-p75" | "p10-p90" | "p5-p95";
  inputs: SimulationInputs;
  numTrials: number;
  presetColors: Record<string, string>;
};

export function AssumptionsOverview({
  activeOverrides,
  fanBandRange,
  inputs,
  numTrials,
  presetColors,
}: AssumptionsOverviewProps) {
  return (
    <>
      <div
        className={`text-label rounded border px-2.5 py-2 leading-relaxed ${presetColors[inputs.preset]}`}
      >
        <span className="text-caption font-bold tracking-wider uppercase">
          {inputs.presetLabel}
        </span>
        <span className="mx-1.5">&mdash;</span>
        {inputs.presetDescription}
      </div>
      <Callout tone="info">
        <span className="text-caption font-bold tracking-wider uppercase">
          {SIMULATION_RUN_SETTINGS_LABELS.taxModes[inputs.taxMode]}
        </span>
        <span className="mx-1.5">&mdash;</span>
        {inputs.taxMode === "simple"
          ? "Single balance, no tax (cFIREsim-comparable)"
          : "Tax-aware multi-account simulation with gross-up"}
      </Callout>

      <div
        data-reading="planSettings"
        className="text-label text-muted bg-surface-primary border-subtle rounded border px-2.5 py-2 leading-relaxed"
      >
        This runs{" "}
        <span className="text-secondary font-semibold">
          {numTrials.toLocaleString()}
        </span>{" "}
        simulated futures. Each trial randomizes annual investment returns
        (correlated log-normal draws per asset class) and inflation (your{" "}
        {formatPercent(inputs.inflationRate, 1)} &plusmn;{" "}
        {formatPercent(inputs.inflationRisk.stdDev, 1)} std dev). Your
        investments follow a glide path that shifts from stocks to bonds as you
        age. At your current allocation, the {growthRateToday()} is{" "}
        <span className="text-secondary font-semibold">
          {formatPercent(inputs.blendedReturn, 1)}
        </span>{" "}
        with{" "}
        <span className="text-secondary font-semibold">
          {formatPercent(inputs.blendedVol, 1)}
        </span>{" "}
        yearly swings, so a typical run grows{" "}
        <span className="text-secondary font-semibold">
          {formatPercent(inputs.blendedMedianRate, 2)}
        </span>{" "}
        a year: the page&apos;s &ldquo;{BLENDED_RETURN_TILE.name}&rdquo;. The
        fan chart&apos;s band:{" "}
        {
          SIMULATION_BANDS[fanBandRange === "off" ? "p25-p75" : fanBandRange]
            .name
        }
        . {YOUR_RATE_NOTE}
      </div>

      {activeOverrides.length > 0 && (
        <Callout tone="info">
          <span className="font-semibold">Set by you:</span>
          <ul className="mt-0.5 ml-3 list-disc space-y-0">
            {activeOverrides.map((o) => (
              <li key={o}>{o}</li>
            ))}
          </ul>
        </Callout>
      )}
    </>
  );
}
