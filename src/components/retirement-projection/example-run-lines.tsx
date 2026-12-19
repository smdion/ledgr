/** The Balance chart's example runs: their lines, and legend entries that dim the other two. */
import { Line } from "recharts";
import { Button } from "@/components/ui/button";
import type { chartLinePalette } from "@/lib/utils/colors";
import { YEAR_READING_LABELS } from "@/lib/config/display-labels/retirement-projection";
import type { ExampleRuns } from "@/lib/pure/simulation/example-runs";

export type Run = keyof ExampleRuns;
/** The runs in legend order, bottom to top. */
export const RUNS = ["low", "middle", "high"] as const satisfies readonly Run[];
const LABELS = YEAR_READING_LABELS.exampleRuns;
const dataKey = (run: Run) => `run_${run}`;

/** A year's example-run balances as chart datum fields; none before a run that has them. */
export const points = (runs: ExampleRuns | null | undefined) =>
  runs ? Object.fromEntries(RUNS.map((run) => [dataKey(run), runs[run]])) : {};

/** Whether any chart datum holds example-run balances (a cached older run has none). */
export const hasPoints = (data: readonly object[]) =>
  data.some((datum) => dataKey("middle") in datum);

/** Each run's line color: the middle run takes the Simulation median's. */
export const colorsOf = (
  palette: ReturnType<typeof chartLinePalette>,
): ExampleRuns<string> => ({
  low: palette.runLow,
  middle: palette.simulationMedian,
  high: palette.runHigh,
});

type RunStyle = { colors: ExampleRuns<string>; focus: Run | null };

/** The lines, called as a function: Recharts reads the chart's own children. */
export const lines = ({ colors, focus }: RunStyle) =>
  RUNS.map((run) => (
    <Line
      key={run}
      type="monotone"
      yAxisId="balance"
      dataKey={dataKey(run)}
      stroke={colors[run]}
      strokeWidth={2}
      strokeOpacity={focus && focus !== run ? 0.2 : 1}
      dot={false}
      isAnimationActive={false}
    />
  ));

/** One legend entry per run; pointing at or focusing one dims the other two. */
export function Legend({
  colors,
  onFocus,
}: Pick<RunStyle, "colors"> & { onFocus: (run: Run | null) => void }) {
  return RUNS.map((run) => (
    <Button
      key={run}
      variant="ghost"
      size="xs"
      className="text-caption gap-1 !p-0"
      onMouseEnter={() => onFocus(run)}
      onMouseLeave={() => onFocus(null)}
      onFocus={() => onFocus(run)}
      onBlur={() => onFocus(null)}
    >
      <span
        className="h-0.5 w-3 rounded"
        style={{ backgroundColor: colors[run] }}
      />
      {LABELS[run]}
    </Button>
  ));
}
