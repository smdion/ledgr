/** Trends' choice of what its charts run along: the year, or the primary person's age. */
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { ChartXAxisMode } from "./net-worth-line-chart";

export function ChartXAxisChoice({
  value,
  onChange,
}: {
  value: ChartXAxisMode;
  onChange: (mode: ChartXAxisMode) => void;
}) {
  return (
    <div className="flex items-center justify-end gap-1.5 text-xs">
      <span className="text-muted">X-Axis:</span>
      <SegmentedControl
        ariaLabel="X-Axis"
        value={value}
        onChange={onChange}
        options={[
          { value: "year", label: "Year" },
          { value: "age", label: "Age" },
        ]}
      />
    </div>
  );
}
