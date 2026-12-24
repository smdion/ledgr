"use client";

import { useState, useMemo } from "react";
import { trpc } from "@/lib/trpc";
import { Card } from "@/components/ui/card";
import { HelpTip } from "@/components/ui/help-tip";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { useToday } from "@/lib/hooks/use-today";
import {
  COMPARISON_BASIS_NOTES,
  COMPARISON_HELP,
  NOT_RECORDED_LABEL,
} from "@/lib/config/display-labels";
import { Skeleton } from "@/components/ui/skeleton";
import { gainLossTextColor } from "@/lib/utils/colors";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { ComparePoint, CompareRow } from "./net-worth-compare-parts";

type PresetKey = "1m" | "3m" | "6m" | "ytd" | "1y" | "yoy" | "custom";

const PRESETS: { key: PresetKey; label: string }[] = [
  { key: "1m", label: "1 Month" },
  { key: "3m", label: "3 Months" },
  { key: "6m", label: "6 Months" },
  { key: "ytd", label: "YTD" },
  { key: "1y", label: "1 Year" },
  { key: "yoy", label: "Year vs Year" },
  { key: "custom", label: "Custom" },
];

function toDateStr(d: Date): string {
  // Local day — these strings are compared against `snapshot_date` (a
  // date-only column), so a UTC render would shift the preset range by a
  // day every evening in a US timezone.
  return calendarDateOf(d);
}

/** The day a preset compares today with. */
function getPresetFrom(preset: PresetKey, today: Date): string {
  const d = new Date(today);
  switch (preset) {
    case "3m":
      d.setMonth(d.getMonth() - 3);
      return toDateStr(d);
    case "6m":
      d.setMonth(d.getMonth() - 6);
      return toDateStr(d);
    case "ytd":
      return `${d.getFullYear()}-01-01`;
    case "1y":
      d.setFullYear(d.getFullYear() - 1);
      return toDateStr(d);
    case "1m":
    case "custom":
    default:
      d.setMonth(d.getMonth() - 1);
      return toDateStr(d);
  }
}

export function NetWorthCompare({
  availableYears,
  useMarketValue = true,
}: {
  availableYears?: number[];
  useMarketValue?: boolean;
}) {
  const today = useToday();
  const currentYear = today.getFullYear();
  const years = useMemo(() => {
    if (availableYears && availableYears.length > 0)
      return [...availableYears].sort((a, b) => a - b);
    // Fallback: generate a range from 2015 to current year
    const result: number[] = [];
    for (let y = 2015; y <= currentYear; y++) result.push(y);
    return result;
  }, [availableYears, currentYear]);

  const [activePreset, setActivePreset] = useState<PresetKey>("1y");
  const presetFrom = getPresetFrom(activePreset, today);
  const [customFrom, setCustomFrom] = useState(presetFrom);
  const [customTo, setCustomTo] = useState<string | null>(null);
  const [yoyFrom, setYoyFrom] = useState(
    years.length >= 2 ? years[years.length - 2]! : currentYear - 1,
  );
  const [yoyTo, setYoyTo] = useState(years[years.length - 1]!);

  const dateFrom =
    activePreset === "yoy"
      ? `${yoyFrom}-12-31`
      : activePreset === "custom"
        ? customFrom
        : presetFrom;
  // The chosen end date; null means today, which the server reads as the household's day.
  let chosenTo: string | null = null;
  if (activePreset === "custom") chosenTo = customTo;
  else if (activePreset === "yoy" && yoyTo !== currentYear)
    chosenTo = `${yoyTo}-12-31`;
  const dateTo = chosenTo ?? toDateStr(today);

  const { data, ...comparison } = trpc.netWorth.computeComparison.useQuery(
    { dateFrom, dateTo: chosenTo ?? undefined, useMarketValue },
    { enabled: !!dateFrom && !!dateTo && dateFrom < dateTo },
  );

  return (
    <Card
      title={
        <>
          Net Worth Comparison <HelpTip text={COMPARISON_HELP} />
        </>
      }
      className="mb-8"
      isCollapsible
      isDefaultOpen={false}
    >
      {/* Preset buttons */}
      <div className="mb-4 flex flex-wrap gap-1.5">
        {PRESETS.map((p) => (
          <button
            key={p.key}
            onClick={() => setActivePreset(p.key)}
            className={`rounded-full px-3 py-1 text-xs transition-colors ${
              activePreset === p.key
                ? "bg-blue-600 text-white"
                : "bg-surface-elevated text-muted hover:bg-surface-strong"
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>

      {/* Year vs Year pickers */}
      {activePreset === "yoy" && (
        <div className="mb-4 flex items-center gap-3">
          <div className="flex items-center gap-1.5">
            <label className="text-muted text-xs">From Year</label>
            <select
              aria-label="From Year"
              value={yoyFrom}
              onChange={(e) => setYoyFrom(Number(e.target.value))}
              className="border-strong rounded border px-2 py-1 text-sm"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
          <span className="text-faint text-sm">vs</span>
          <div className="flex items-center gap-1.5">
            <label className="text-muted text-xs">To Year</label>
            <select
              aria-label="To Year"
              value={yoyTo}
              onChange={(e) => setYoyTo(Number(e.target.value))}
              className="border-strong rounded border px-2 py-1 text-sm"
            >
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* Custom date pickers */}
      {activePreset === "custom" && (
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1.5">
            <label className="text-muted text-xs">From</label>
            <input
              aria-label="From"
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="border-strong rounded border px-2 py-1 text-sm"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <label className="text-muted text-xs">To</label>
            <input
              aria-label="To"
              type="date"
              value={dateTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="border-strong rounded border px-2 py-1 text-sm"
            />
          </div>
        </div>
      )}

      {queryPending(comparison) && (
        <QueryBoundary
          query={comparison}
          what="the comparison"
          fallback={
            <div className="space-y-2">
              <Skeleton className="h-16" />
              <Skeleton className="h-32" />
            </div>
          }
        />
      )}
      {dateFrom >= dateTo && (
        <p className="text-sm text-yellow-600">
          Start date must be before end date.
        </p>
      )}

      {/* Results */}
      {data && (
        <div className="space-y-5">
          {/* Summary row */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <ComparePoint point={data.from} />

            {/* Change */}
            <div className="order-last col-span-2 flex flex-col items-center justify-center text-center sm:order-none sm:col-span-1">
              {data.absoluteChange === null || data.percentChange === null ? (
                <p className="text-muted text-sm">{NOT_RECORDED_LABEL}</p>
              ) : (
                <>
                  <p
                    className={`text-xl font-bold ${gainLossTextColor(data.absoluteChange, "good")}`}
                  >
                    {data.absoluteChange >= 0 ? "+" : ""}
                    {formatCurrency(data.absoluteChange)}
                  </p>
                  <p
                    className={`text-sm ${data.absoluteChange >= 0 ? "text-green-500" : "text-red-500"}`}
                  >
                    {data.percentChange >= 0 ? "+" : ""}
                    {formatPercent(data.percentChange, 1)}
                  </p>
                </>
              )}
            </div>

            <ComparePoint point={data.to} />
          </div>

          {/* Category breakdown */}
          <div className="border-subtle border-t pt-3">
            <p className="text-muted mb-2 text-xs font-medium tracking-wide uppercase">
              Change by Category
            </p>
            <div className="space-y-1.5">
              {data.categories
                .filter((c) => c.from !== 0 || c.to !== 0 || c.delta !== 0)
                .map((cat) => (
                  <CompareRow key={cat.label} row={cat} kind="category" />
                ))}
              <CompareRow
                row={{
                  label: "Net Worth",
                  from: data.from.netWorth,
                  to: data.to.netWorth,
                  delta: data.absoluteChange,
                }}
                kind="total"
              />
            </div>
          </div>

          {/* Portfolio sub-breakdown by tax type */}
          {data.portfolioBreakdown.length > 0 && (
            <div className="border-subtle border-t pt-3">
              <p className="text-muted mb-2 text-xs font-medium tracking-wide uppercase">
                Portfolio by Tax Type
              </p>
              <div className="space-y-1">
                {data.portfolioBreakdown.map((pb) => (
                  <CompareRow key={pb.label} row={pb} kind="taxType" />
                ))}
              </div>
            </div>
          )}

          <div className="text-caption text-faint border-subtle space-y-0.5 border-t pt-2">
            {COMPARISON_BASIS_NOTES.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </div>
        </div>
      )}
    </Card>
  );
}
