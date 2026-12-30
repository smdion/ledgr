"use client";

/** A dollar pie beside its legend: each line's share of `total` and amount. A line below zero has
 *  no slice, since a ring can't draw it. */
import { PieChart, Pie, Cell, Tooltip as RechartsTooltip } from "recharts";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { safeDivide } from "@/lib/utils/math";
import { CHART_FONT } from "./chart-defaults";
import { ChartFrame } from "./chart-frame";
import { pieSummary } from "./pie.summary";

export function LocationPie({
  label,
  data,
  total,
}: {
  label: string;
  data: { name: string; value: number; color: string }[];
  /** Null: amounts only. */
  total: number | null;
}) {
  const slices = data.filter((d) => d.value > 0);
  return (
    <div className="flex flex-col items-center gap-4 sm:flex-row">
      <div className="w-full sm:w-1/2">
        <ChartFrame summary={pieSummary(label, data)} height={200}>
          <PieChart>
            <Pie
              isAnimationActive={false}
              data={slices}
              cx="50%"
              cy="50%"
              innerRadius={50}
              outerRadius={80}
              dataKey="value"
              paddingAngle={2}
              label={false}
            >
              {slices.map((d) => (
                <Cell key={d.name} fill={d.color} />
              ))}
            </Pie>
            <RechartsTooltip
              formatter={(value) => formatCurrency(Number(value))}
              contentStyle={{ fontSize: CHART_FONT.tooltip }}
            />
          </PieChart>
        </ChartFrame>
      </div>
      <div className="flex-1 space-y-1.5">
        {data.map((d) => (
          <div
            key={d.name}
            className="flex items-center justify-between gap-2 text-sm"
          >
            <span className="flex items-center gap-2">
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{
                  backgroundColor: d.value > 0 ? d.color : "transparent",
                }}
              />
              <span className="text-muted">{d.name}</span>
            </span>
            <div className={`text-right ${d.value < 0 ? "text-red-600" : ""}`}>
              {total !== null && (
                <span className="font-medium">
                  {formatPercent(safeDivide(d.value, total, 0))}
                </span>
              )}
              <span
                className={`ml-2 text-xs ${d.value < 0 ? "" : "text-faint"}`}
              >
                {formatCurrency(d.value)}
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
