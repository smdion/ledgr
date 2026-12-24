import { CHART_COLORS } from "@/lib/utils/colors";

/**
 * The chart colour theme. A line that fails 3:1 on a dark card gets its
 * dark shade. Charts not on it yet still read CHART_COLORS (tests/lint/chart-theme.test.ts).
 */
export function chartTheme(dark: boolean) {
  const gain = dark ? "#4ade80" : "#16a34a"; // green-600, remapped in dark
  const loss = dark ? "#f87171" : "#dc2626"; // red-600, remapped in dark
  const axis = dark ? "#94a3b8" : "#6b7280"; // text-muted
  const grid = dark ? "#334155" : "#e5e7eb"; // surface-strong
  return {
    ...CHART_COLORS,
    netWorth: dark ? "#818cf8" : "#4f46e5", // indigo-400 / indigo-600
    /** Performance's balance line. */
    balanceLine: dark ? "#818cf8" : "#4f46e5",
    withdrawalFlow: dark ? "#94a3b8" : "#475569", // slate-400 / slate-600
    simulationMedian: dark ? "#a78bfa" : "#7c3aed", // violet-400 / violet-600
    runLow: dark ? "#f87171" : "#dc2626", // red-400 / red-600
    runHigh: dark ? "#34d399" : "#059669", // emerald-400 / emerald-600
    gain,
    loss,
    axis,
    axisLine: dark ? "#475569" : "#d1d5db",
    grid,
    /** Tooltips: surface-elevated, with the text tokens. */
    tooltipBg: dark ? "#253347" : "#f3f4f6",
    tooltipBorder: dark ? "#334155" : "#e5e7eb",
    tooltipText: dark ? "#f1f5f9" : "#111827",
    tooltipMuted: dark ? "#94a3b8" : "#6b7280",
    dotFill: dark ? "#1e293b" : "#ffffff",
    refLine: dark ? "#64748b" : "#9ca3af",
  };
}

export type ChartTheme = ReturnType<typeof chartTheme>;
