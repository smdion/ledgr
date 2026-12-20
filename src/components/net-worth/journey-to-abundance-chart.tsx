"use client";

import { useMemo } from "react";
import { Card } from "@/components/ui/card";
import { HelpTip } from "@/components/ui/help-tip";
import { formatCurrency } from "@/lib/utils/format";
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  Legend,
} from "recharts";
import { ChartFrame } from "@/components/charts/chart-frame";
import { CHART_COLORS, chartLinePalette } from "@/lib/utils/colors";
import { useTheme } from "@/lib/hooks/use-theme";
import { CHART_FONT } from "@/components/charts/chart-defaults";
import {
  WEALTH_FORMULA_AGE_CUTOFF,
  WEALTH_FORMULA_BASE_DENOMINATOR,
  WEALTH_FORMULA_MULTIPLIER,
} from "@/lib/constants";
import { compactCurrency, type HistoryRow } from "./types";
import { journeySummary } from "./journey-to-abundance-chart.summary";

import type { ChartXAxisMode } from "./net-worth-line-chart";

/** The AAW Score's expected net worth, at the row's own average age and income. Null where
 *  the income isn't known: a gap in both benchmark lines. */
function benchmarkWealth(h: HistoryRow, displayAge: number): number | null {
  if (h.effectiveIncome === null) return null;
  if (h.effectiveIncome <= 0) return 0;
  const age = h.averageAge > 0 ? h.averageAge : displayAge;
  const yearsUntil40 = Math.max(0, WEALTH_FORMULA_AGE_CUTOFF - age);
  return (
    (age * h.effectiveIncome) / (WEALTH_FORMULA_BASE_DENOMINATOR + yearsUntil40)
  );
}

export function JourneyToAbundanceChart({
  history,
  primaryBirthYear,
  xAxisMode = "age",
}: {
  history: HistoryRow[];
  primaryBirthYear: number;
  xAxisMode?: ChartXAxisMode;
}) {
  const c = {
    ...CHART_COLORS,
    ...chartLinePalette(useTheme().resolvedTheme === "dark"),
  };
  const chartData = useMemo(() => {
    return history.map((h) => {
      const displayAge = h.year - primaryBirthYear; // X-axis: primary person's age
      const avgWealth = benchmarkWealth(h, displayAge);
      return {
        year: h.year,
        age: displayAge,
        netWorth: h.netWorth,
        portfolio: h.portfolioTotal,
        avgWealth,
        prodigiousWealth:
          avgWealth === null ? null : avgWealth * WEALTH_FORMULA_MULTIPLIER,
      };
    });
  }, [history, primaryBirthYear]);

  if (chartData.length < 2) return null;

  // Check if we have income data for the benchmarks
  const hasIncome = chartData.some(
    (d) => d.avgWealth !== null && d.avgWealth > 0,
  );

  return (
    <Card
      title={
        <>
          Journey to Abundance{" "}
          <HelpTip text="From The Millionaire Next Door: Average Accumulator of Wealth = Age x Average Income / 10, using your household's average age. Prodigious = 2x that. Lines show your portfolio and net worth against these benchmarks." />
        </>
      }
      className="mb-8"
    >
      <ChartFrame
        summary={journeySummary(chartData, xAxisMode === "year", hasIncome)}
        height={350}
      >
        <LineChart
          data={chartData}
          margin={{ top: 5, right: 10, left: 10, bottom: 5 }}
        >
          <CartesianGrid strokeDasharray="3 3" stroke={CHART_COLORS.mcGrid} />
          <XAxis
            dataKey={xAxisMode === "year" ? "year" : "age"}
            tick={{ fontSize: CHART_FONT.xTick, fill: CHART_COLORS.mcAxis }}
            label={
              xAxisMode === "age"
                ? {
                    value: "Age",
                    position: "insideBottom",
                    offset: -2,
                    fontSize: CHART_FONT.xTick,
                  }
                : undefined
            }
          />
          <YAxis
            tick={{ fontSize: CHART_FONT.tick, fill: CHART_COLORS.mcAxis }}
            tickFormatter={compactCurrency}
            width={65}
          />
          <RechartsTooltip
            formatter={(value: unknown) => [
              formatCurrency(Number(value)),
              undefined,
            ]}
            labelFormatter={(label: unknown) =>
              xAxisMode === "year" ? String(label) : `Age ${label}`
            }
            contentStyle={{ fontSize: CHART_FONT.tooltip }}
          />
          <Legend
            wrapperStyle={{
              fontSize: CHART_FONT.legend,
              lineHeight: "1.5",
              paddingTop: 4,
            }}
          />
          {hasIncome && (
            <Line
              type="monotone"
              dataKey="avgWealth"
              name="Avg Wealth"
              stroke={CHART_COLORS.avgWealth}
              strokeWidth={2}
              strokeDasharray="8 4"
              dot={false}
            />
          )}
          {hasIncome && (
            <Line
              type="monotone"
              dataKey="prodigiousWealth"
              name="Prodigious Wealth"
              stroke={CHART_COLORS.prodigiousWealth}
              strokeWidth={2}
              strokeDasharray="8 4"
              dot={false}
            />
          )}
          <Line
            type="monotone"
            dataKey="portfolio"
            name="Portfolio"
            stroke={CHART_COLORS.portfolio}
            strokeWidth={2}
            dot={{ r: 3 }}
          />
          <Line
            type="monotone"
            dataKey="netWorth"
            name="Net Worth"
            stroke={c.netWorth}
            strokeWidth={3}
            dot={{ r: 4 }}
            activeDot={{ r: 6 }}
          />
        </LineChart>
      </ChartFrame>
      {!hasIncome && (
        <p className="text-faint mt-2 text-xs">
          Add gross income to annual net worth records to see wealth benchmark
          lines.
        </p>
      )}
    </Card>
  );
}
