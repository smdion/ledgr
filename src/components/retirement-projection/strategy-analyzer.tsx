import { NotConfiguredNotice } from "@/components/ui/not-configured-notice";
import { MEANINGFUL_CHANGE } from "@/lib/pure/retirement/strategy-levers";
import type { RouterOutputs } from "@/lib/trpc";
import { formatSuccessPercent } from "@/lib/utils/format";
import { gainLossTextColor } from "@/lib/utils/colors";
import { comparisonRunWords } from "@/lib/config/display-labels/simulation-results";
import { Button } from "@/components/ui/button";
import { Callout } from "@/components/ui/callout";
import { TextAction } from "@/components/ui/text-action";
type StrategyAnalyzerProps = {
  analyzerEnabled: boolean;
  setAnalyzerEnabled: (enabled: boolean) => void;
  analyzerQuery: {
    data: RouterOutputs["projection"]["computeStrategyAnalysis"] | undefined;
    isLoading: boolean;
    isError: boolean;
  };
};
/** A change in percentage points, signed and coloured; nothing for none. */
function Delta({ pp }: { pp: number }) {
  if (pp === 0) return null;
  return (
    <span className={gainLossTextColor(pp)}>
      {" "}
      ({pp > 0 ? "+" : ""}
      {pp}pp)
    </span>
  );
}
/** The opt-in strategy analyzer: its button, its states and the levers it ranks. */
export function StrategyAnalyzer({
  analyzerEnabled,
  setAnalyzerEnabled,
  analyzerQuery,
}: StrategyAnalyzerProps) {
  const { data } = analyzerQuery;
  const dismiss = (
    <span className="ml-2">
      <TextAction tone="muted" onClick={() => setAnalyzerEnabled(false)}>
        Dismiss
      </TextAction>
    </span>
  );
  return (
    <div className="mt-4 border-t pt-3">
      {!analyzerEnabled ? (
        <div className="flex justify-end">
          <Button
            variant="secondary"
            size="xs"
            onClick={() => setAnalyzerEnabled(true)}
          >
            Analyze My Strategy →
          </Button>
        </div>
      ) : analyzerQuery.isLoading ? (
        <div className="text-muted animate-pulse py-3 text-center text-xs">
          Running scenario analysis...
        </div>
      ) : data && !data.baseline ? (
        "notConfigured" in data ? (
          <NotConfiguredNotice reason={data.notConfigured} />
        ) : (
          <Callout tone="warn">
            Add a person and configure retirement settings to analyze your
            strategy.
          </Callout>
        )
      ) : data?.baseline && data.recommendations.length > 0 ? (
        <Callout tone="info">
          <div className="mb-3 flex items-center justify-between">
            <div>
              <h4 className="text-sm font-semibold text-blue-800">
                Strategy Analysis — {data.strategyLabel}
              </h4>
              <p className="text-label">
                Current settings:{" "}
                {formatSuccessPercent(data.baseline.successRate)} success ·{" "}
                {formatSuccessPercent(data.baseline.stabilityRate)} stability
              </p>
            </div>
            {dismiss}
          </div>
          <div className="space-y-2">
            {data.recommendations.map((rec, i) => (
              <div key={rec.label} className="flex items-start gap-2 text-xs">
                <span className="shrink-0 font-bold text-blue-800">
                  {i + 1}.
                </span>
                <div>
                  <span className="text-primary">
                    {rec.label}: {rec.currentValue} → {rec.adjustedValue}
                  </span>
                  <div className="mt-0.5">
                    Success: {formatSuccessPercent(rec.successRate)}
                    <Delta pp={Math.round(rec.successDelta * 100)} />
                    {" · "}Stability: {formatSuccessPercent(rec.stabilityRate)}
                    <Delta pp={Math.round(rec.stabilityDelta * 100)} />
                  </div>
                </div>
              </div>
            ))}
          </div>
          <p className="text-caption mt-3">
            Full engine assumptions used with only the stated change.{" "}
            {comparisonRunWords(data.run.taxMode)}.
          </p>
        </Callout>
      ) : analyzerQuery.data?.diagnosis === "healthy" ? (
        <Callout tone="success">
          Your strategy is well-optimized — no single parameter change produces
          a meaningful improvement (&gt;{MEANINGFUL_CHANGE * 100}pp). Consider
          broader changes like increasing guaranteed income or adjusting your
          timeline.
          {dismiss}
        </Callout>
      ) : analyzerQuery.isError ? (
        <Callout tone="error">
          Analysis failed. Try again or adjust your inputs.
          {dismiss}
        </Callout>
      ) : analyzerQuery.data ? (
        <Callout tone="warn">
          No parameter changes produce a meaningful improvement (&gt;
          {MEANINGFUL_CHANGE * 100}pp) for your current configuration. The
          biggest gains would come from changes outside strategy parameters
          (saving more, delaying retirement, increasing guaranteed income).
          {dismiss}
        </Callout>
      ) : null}
    </div>
  );
}
