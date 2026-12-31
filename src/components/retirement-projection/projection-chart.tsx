"use client";

/** Balance projection chart — stacked bar (deterministic) + confidence bands + median line. */
import { categoryChartHex, TAX_PIE_COLORS } from "@/lib/utils/colors";
import { chartTheme } from "@/lib/utils/chart-theme";
import { taxTypeLabel } from "@/lib/config/display-labels";
import { YEAR_READING_LABELS } from "@/lib/config/display-labels/retirement-projection";
import { SIMULATION_BAND_NAMES } from "@/lib/config/display-labels/simulation-runs";
import { useTheme } from "@/lib/hooks/use-theme";
import { compactCurrency } from "@/lib/utils/format";
import { formatDiscretionaryTierBreakdown } from "./projection-display";
import { buildStrategyEventStyle } from "./strategy-event-style";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import {
  ComposedChart,
  Bar,
  Area,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip as RechartsTooltip,
  ReferenceLine,
} from "recharts";
import { getAccountSegments, isRothType } from "@/lib/config/account-types";
import { getSegmentBalance } from "@/lib/pure/accounts/account-balance";
import { CHART_FONT } from "@/components/charts/chart-defaults";
import { ChartFrame } from "@/components/charts/chart-frame";
import { balanceSummary } from "./projection-chart.summary";
import { Badge } from "@/components/ui/badge";
import { SectionHeading } from "@/components/ui/section-heading";
import { Callout } from "@/components/ui/callout";
import {
  milestoneIndices,
  yearReadingsOf,
  type YearReading,
} from "@/lib/pure/retirement/year-reading";
import { peopleShown } from "@/lib/pure/household/raise-rates";
import type { ProjectionState } from "./projection-table-types";
import { renderRetirementLine } from "./retirement-year-line";
import { reinvestedItems } from "./table/projection-table-decum-row.model";
import { ProjectionYearTooltip } from "./projection-year-tooltip";
import { useState } from "react";
import * as Example from "./example-run-lines";

// Sporadic strategy adjustments worth marking; Required Withdrawal and Spending-Decline act every year.
const STRATEGY_EVENT_KEYS = [
  "increase",
  "decrease",
  "skip_inflation",
  "ceiling_applied",
  "floor_applied",
] as const;

export function ProjectionChart({ state }: { state: ProjectionState }) {
  const c = chartTheme(useTheme().resolvedTheme === "dark");
  const [focus, setFocus] = useState<Example.Run | null>(null);
  // Check `state.result` before destructuring: TS narrows engineSettings only through the object.
  if (!state.result) return null;

  const {
    result,
    engineSettings,
    isPersonFiltered,
    personFilter,
    personFilterName,
    enginePerPersonSettings,
    getPersonYearTotals,
    planYearOf,
    deflate,
    simulationBandsByYear,
    mcPrefetchQuery,
    viewSimulation: { chartRunIsPreview },
    visibleColumns,
    columnLabel,
    balanceView,
    fanBandRange,
  } = state;

  // Bars show the deterministic projection; the Simulation's band and median overlay it.
  const years = result.projectionByYear;
  // Each retirement year's reinvested-money lines, built once.
  const reinvestedByYear = new Map(
    years.flatMap((y) =>
      y.phase === "decumulation" ? [[y.year, reinvestedItems(y, deflate)]] : [],
    ),
  );
  const readingOf = yearReadingsOf({
    settings: engineSettings,
    perPersonSettings: peopleShown(enginePerPersonSettings, personFilter),
    planYearOf,
    years,
  });
  const retirementIndex = years.findIndex((y) => y.phase === "decumulation");
  const retYear = years[retirementIndex]?.year ?? null;
  // Pin the SS and RMD start years so their lines appear on an odd (skipped) year too.
  const { socialSecurity: socialSecurityIndex, rmd: rmdIndex } =
    milestoneIndices(years);
  const ssStartYear = years[socialSecurityIndex]?.year ?? null;
  const rmdStartYear = years[rmdIndex]?.year ?? null;
  // Guyton-Klinger guardrail event years, pinned like the SS and RMD start years.
  const guardrailIndices = new Set(
    years
      .map((y, i) => ({ y, i }))
      .filter(
        ({ y }) =>
          y.phase === "decumulation" &&
          y.strategyAction != null &&
          (STRATEGY_EVENT_KEYS as readonly string[]).includes(y.strategyAction),
      )
      .map(({ i }) => i),
  );
  const filtered = years.filter(
    (_, i) =>
      i % 2 === 0 ||
      i === retirementIndex ||
      i === socialSecurityIndex ||
      (rmdIndex !== -1 && i === rmdIndex) ||
      guardrailIndices.has(i),
  );

  const TAX_KEYS = (["preTax", "taxFree", "hsa", "afterTax"] as const).filter(
    (t) => visibleColumns.balanceTaxTypes.has(t),
  );

  // Account-level chart segments
  const ACCOUNT_SEGMENTS = getAccountSegments()
    .map((seg) => ({
      key: seg.key,
      hex: categoryChartHex(seg.category, isRothType(seg.subKey)),
      label: columnLabel[seg.key] ?? seg.label,
      get: (yearRow: EngineYearProjection) =>
        getSegmentBalance(yearRow.balanceByAccount, seg),
    }))
    .filter((seg) => visibleColumns.balanceAccounts.has(seg.key));

  // The band drawn; with the band off, the year box still names the middle half of runs.
  const shownBand = fanBandRange === "off" ? "p25-p75" : fanBandRange;
  const readingByYear = new Map<number, YearReading>();
  const routingNoteByYear = new Map<number, string | null>();
  const chartData = filtered.map((yearRow) => {
    const pt = getPersonYearTotals(yearRow);
    const datum: Record<string, number | string> = {
      year: yearRow.year,
    };

    if (balanceView === "taxType") {
      for (const key of TAX_KEYS) {
        const val = pt ? pt.byTaxType[key] : yearRow.balanceByTaxType[key];
        datum[key] = Math.max(0, deflate(val, yearRow.year, "end"));
      }
    } else {
      for (const seg of ACCOUNT_SEGMENTS) {
        const val = pt ? (pt.byAccount[seg.key] ?? 0) : seg.get(yearRow);
        datum[seg.key] = Math.max(0, deflate(val, yearRow.year, "end"));
      }
    }

    // Band areas are already in the shown dollars (simulationDollars).
    const band = simulationBandsByYear?.get(yearRow.year);
    readingByYear.set(
      yearRow.year,
      readingOf(yearRow, {
        personBalance: pt?.balance,
        band,
        range: shownBand,
        deflate,
      }),
    );
    if (band) {
      const { p5: dp5, p10: dp10, p25: dp25, p50: dp50 } = band;
      const { p75: dp75, p90: dp90, p95: dp95 } = band;
      Object.assign(datum, Example.points(band.exampleRuns));
      datum.mc_dp25 = dp25;
      datum.mc_dp75 = dp75;
      datum.mc_p50 = dp50;
      if (fanBandRange === "p5-p95") {
        datum.mc_base = dp5;
        datum.mc_5_10 = dp10 - dp5;
        datum.mc_10_25 = dp25 - dp10;
        datum.mc_25_75 = dp75 - dp25;
        datum.mc_75_90 = dp90 - dp75;
        datum.mc_90_95 = dp95 - dp90;
      } else if (fanBandRange === "p10-p90") {
        datum.mc_base = dp10;
        datum.mc_10_25 = dp25 - dp10;
        datum.mc_25_75 = dp75 - dp25;
        datum.mc_75_90 = dp90 - dp75;
      } else {
        datum.mc_base = dp25;
        datum.mc_25_75 = dp75 - dp25;
      }
    }

    // The Income overlay's series and the milestone legend (decumulation only), deflated.
    if (yearRow.phase === "decumulation") {
      datum._ssIncome = deflate(yearRow.ssIncome, yearRow.year);
      datum._totalWithdrawal = deflate(yearRow.totalWithdrawal, yearRow.year);
      datum._rmdAmount = deflate(yearRow.rmdAmount, yearRow.year);
      // "Why was this account used" hover note (projection-display.ts).
      routingNoteByYear.set(
        yearRow.year,
        formatDiscretionaryTierBreakdown(
          yearRow.discretionaryTierBreakdown?.map((t) => ({
            ...t,
            amount: deflate(t.amount, yearRow.year),
          })),
        ) ?? null,
      );
    }

    return datum;
  });

  const segmentKeys =
    balanceView === "taxType"
      ? TAX_KEYS.map((k) => ({
          key: k,
          hex: TAX_PIE_COLORS[k],
          label: taxTypeLabel(k),
        }))
      : ACCOUNT_SEGMENTS.map((s) => ({
          key: s.key,
          hex: s.hex,
          label: s.label,
        }));

  const hasSimulationData = simulationBandsByYear != null;
  const showSimulation = hasSimulationData && fanBandRange !== "off";
  const { showBars, showIncome } = state;
  // Example runs fade the bars and band and take the median's and Income's place.
  const runs = state.showExampleRuns && Example.hasPoints(chartData);
  const faint = runs ? 0.35 : 1;
  const runColors = Example.colorsOf(c);

  // Income overlay (withdrawal + SS, secondary axis) only with nonzero decumulation data.
  const hasIncomeData = chartData.some(
    (d) => Number(d._totalWithdrawal) > 0 || Number(d._ssIncome) > 0,
  );
  const showIncomeOverlay = showIncome && hasIncomeData && !runs;

  // Markers for sporadic strategy adjustments (guardrails, clamps), not every-year actions.
  // Styling is shared with the table tooltip via projection-display.ts.
  const STRATEGY_EVENT_STYLE = buildStrategyEventStyle(engineSettings);
  const strategyEventStyleKeys = Object.keys(STRATEGY_EVENT_STYLE);
  const guardrailEvents = years
    .filter(
      (y): y is Extract<typeof y, { phase: "decumulation" }> =>
        y.phase === "decumulation" &&
        y.strategyAction != null &&
        strategyEventStyleKeys.includes(y.strategyAction),
    )
    .map((y) => ({
      year: y.year,
      style: STRATEGY_EVENT_STYLE[y.strategyAction as string]!,
    }));
  // The legend says what each mark on the chart means, once.
  const guardrailStyles = [...new Set(guardrailEvents.map((ev) => ev.style))];

  // Years the plan couldn't fund (the engine's unmetNeedMaterial), apart from guardrailEvents:
  // a cut year can also be a shortfall year.
  const shortfallEvents = years
    .filter(
      (y): y is Extract<typeof y, { phase: "decumulation" }> =>
        y.phase === "decumulation" && y.unmetNeedMaterial === true,
    )
    .map((y) => ({ year: y.year, amount: y.unmetNeed ?? 0 }));

  return (
    <div className="bg-surface-sunken chart-fade-in rounded-lg p-3">
      <div className="mb-2 flex items-start justify-between gap-2">
        <SectionHeading as="h5">
          <Badge color="blue" case="normal" className="mr-1.5">
            $
          </Badge>
          Balance Projection
          {isPersonFiltered && (
            <span className="text-caption text-faint ml-2 font-normal normal-case">
              {personFilterName}
            </span>
          )}
          {!simulationBandsByYear && mcPrefetchQuery.isFetching && (
            <span className="text-micro ml-2 animate-pulse font-normal text-purple-600 normal-case">
              Simulating...
            </span>
          )}
          {hasSimulationData && chartRunIsPreview && (
            <span className="text-micro ml-2 font-normal text-purple-600 normal-case">
              Sim. preview
            </span>
          )}
        </SectionHeading>
      </div>
      {/* Its own callout: this chart's one deterministic path, not the Simulation's ring. */}
      {shortfallEvents.length > 0 && (
        <Callout tone="error" className="mb-2">
          ⚠ {shortfallEvents.length} year
          {shortfallEvents.length === 1 ? "" : "s"} in this deterministic
          projection couldn&apos;t fund the actual spending need — see the
          marked ages below.
        </Callout>
      )}
      <div className="h-[320px]">
        <ChartFrame summary={balanceSummary(chartData, segmentKeys)}>
          <ComposedChart
            data={chartData}
            margin={{ top: 5, right: 15, left: 5, bottom: 5 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke={c.grid} />
            <XAxis
              dataKey="year"
              tick={{ fontSize: CHART_FONT.tick, fill: c.axis }}
              tickLine={false}
              axisLine={{ stroke: c.axisLine }}
            />
            <YAxis
              yAxisId="balance"
              tick={{ fontSize: CHART_FONT.tick, fill: c.axis }}
              tickLine={false}
              axisLine={false}
              tickFormatter={(v: number) => compactCurrency(v)}
              width={55}
            />
            {showIncomeOverlay && (
              <YAxis
                yAxisId="income"
                orientation="right"
                tick={{
                  fontSize: CHART_FONT.tick,
                  fill: c.axis,
                }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(v: number) => compactCurrency(v)}
                width={55}
              />
            )}
            <RechartsTooltip
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null; // Recharts' runtime props, not our types: kept guarded.
                const year = Number(payload[0]?.payload?.year);
                const reading = readingByYear.get(year);
                if (!reading) return null;
                const action = reading.flows?.strategyAction;
                return (
                  <ProjectionYearTooltip
                    reading={reading}
                    showRuns={runs}
                    reinvested={reinvestedByYear.get(year) ?? []}
                    routingNote={routingNoteByYear.get(year) ?? null}
                    strategyEvent={
                      action ? STRATEGY_EVENT_STYLE[action] : undefined
                    }
                  />
                );
              }}
            />

            {/* MC percentile fan — behind bars */}
            {showSimulation && (
              <>
                <Area
                  type="monotone"
                  yAxisId="balance"
                  dataKey="mc_base"
                  stackId="mc"
                  fill="transparent"
                  stroke="none"
                  isAnimationActive={false}
                />
                {fanBandRange === "p5-p95" && (
                  <Area
                    type="monotone"
                    yAxisId="balance"
                    dataKey="mc_5_10"
                    stackId="mc"
                    fill={c.simulationBandOuter}
                    fillOpacity={0.4 * faint}
                    stroke="none"
                    isAnimationActive={false}
                  />
                )}
                {fanBandRange !== "p25-p75" && (
                  <Area
                    type="monotone"
                    yAxisId="balance"
                    dataKey="mc_10_25"
                    stackId="mc"
                    fill={c.simulationBandInner}
                    fillOpacity={0.35 * faint}
                    stroke="none"
                    isAnimationActive={false}
                  />
                )}
                <Area
                  type="monotone"
                  yAxisId="balance"
                  dataKey="mc_25_75"
                  stackId="mc"
                  fill={c.simulationBandMiddle}
                  fillOpacity={0.2 * faint}
                  stroke="none"
                  isAnimationActive={false}
                />
                {fanBandRange !== "p25-p75" && (
                  <Area
                    type="monotone"
                    yAxisId="balance"
                    dataKey="mc_75_90"
                    stackId="mc"
                    fill={c.simulationBandInner}
                    fillOpacity={0.35 * faint}
                    stroke="none"
                    isAnimationActive={false}
                  />
                )}
                {fanBandRange === "p5-p95" && (
                  <Area
                    type="monotone"
                    yAxisId="balance"
                    dataKey="mc_90_95"
                    stackId="mc"
                    fill={c.simulationBandOuter}
                    fillOpacity={0.4 * faint}
                    stroke="none"
                    isAnimationActive={false}
                  />
                )}
              </>
            )}

            {/* Stacked bars — deterministic breakdown */}
            {showBars &&
              segmentKeys.map((seg, i) => (
                <Bar
                  key={seg.key}
                  dataKey={seg.key}
                  yAxisId="balance"
                  stackId="det"
                  fill={seg.hex}
                  fillOpacity={0.85 * faint}
                  isAnimationActive={false}
                  radius={
                    i === segmentKeys.length - 1 ? [2, 2, 0, 0] : undefined
                  }
                />
              ))}

            {/* Decumulation-year income overlay on the right-hand axis: total
                withdrawal and Social Security as two lines, not
                stacked, since they come from different sources. */}
            {showIncomeOverlay && (
              <>
                <Line
                  type="monotone"
                  yAxisId="income"
                  dataKey="_totalWithdrawal"
                  name={YEAR_READING_LABELS.withdrawal}
                  stroke={c.withdrawalFlow}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
                <Line
                  type="monotone"
                  yAxisId="income"
                  dataKey="_ssIncome"
                  name="Social Security"
                  stroke={c.ssMarker}
                  strokeWidth={2}
                  dot={false}
                  isAnimationActive={false}
                  connectNulls
                />
              </>
            )}

            {runs && Example.lines({ colors: runColors, focus })}
            {showSimulation && !runs && (
              <Line
                type="monotone"
                yAxisId="balance"
                dataKey="mc_p50"
                stroke={c.simulationMedian}
                strokeWidth={2}
                strokeDasharray="6 3"
                dot={false}
                isAnimationActive={false}
              />
            )}

            {renderRetirementLine(chartData, retYear)}

            {/* Social Security start age marker */}
            {chartData.some((d) => Number(d.year) === ssStartYear) && (
              <ReferenceLine
                yAxisId="balance"
                x={ssStartYear ?? undefined}
                stroke={c.ssMarker}
                strokeDasharray="6 3"
                strokeWidth={1}
                label={{
                  value: "SS",
                  position: "top",
                  fontSize: CHART_FONT.tiny,
                  fill: c.ssMarker,
                }}
              />
            )}

            {/* RMD start age marker */}
            {rmdStartYear != null &&
              chartData.some((d) => Number(d.year) === rmdStartYear) && (
                <ReferenceLine
                  yAxisId="balance"
                  x={rmdStartYear}
                  stroke={c.rmdMarker}
                  strokeDasharray="6 3"
                  strokeWidth={1}
                  label={{
                    value: "RMD",
                    position: "top",
                    fontSize: CHART_FONT.tiny,
                    fill: c.rmdMarker,
                  }}
                />
              )}

            {/* Guardrail event markers: the years a raise or cut triggered. */}
            {guardrailEvents.map(
              (ev) =>
                chartData.some((d) => Number(d.year) === ev.year) && (
                  <ReferenceLine
                    key={`guardrail-${ev.year}`}
                    yAxisId="balance"
                    x={ev.year}
                    stroke={ev.style.color}
                    strokeDasharray="2 2"
                    strokeWidth={1}
                    label={{
                      value: ev.style.symbol,
                      position: "insideTopRight",
                      fontSize: CHART_FONT.tiny,
                      fill: ev.style.color,
                    }}
                  />
                ),
            )}

            {/* Unmet-need markers (shortfallEvents), darker red: a "couldn't fund it" alarm. */}
            {shortfallEvents.map(
              (ev) =>
                chartData.some((d) => Number(d.year) === ev.year) && (
                  <ReferenceLine
                    key={`shortfall-${ev.year}`}
                    yAxisId="balance"
                    x={ev.year}
                    stroke={c.shortfallMarker}
                    strokeDasharray="2 2"
                    strokeWidth={1.5}
                    label={{
                      value: "⚠",
                      position: "insideBottomRight",
                      fontSize: CHART_FONT.tiny,
                      fill: c.shortfallMarker,
                    }}
                  />
                ),
            )}
          </ComposedChart>
        </ChartFrame>
      </div>
      <div className="text-caption text-faint mt-2 flex flex-wrap items-center gap-3">
        {segmentKeys.map((seg) => (
          <span key={seg.key} className="flex items-center gap-1">
            <span
              className="h-2 w-2 rounded"
              style={{ backgroundColor: seg.hex }}
            />{" "}
            {seg.label}
          </span>
        ))}
        {showIncomeOverlay && (
          <>
            <span className="flex items-center gap-1">
              <span
                className="h-0.5 w-3 rounded"
                style={{ backgroundColor: c.withdrawalFlow }}
              />{" "}
              Withdrawal
            </span>
            <span className="flex items-center gap-1">
              <span
                className="h-0.5 w-3 rounded"
                style={{ backgroundColor: c.ssMarker }}
              />{" "}
              SS Income
            </span>
          </>
        )}
        {runs && <Example.Legend colors={runColors} onFocus={setFocus} />}
        {hasSimulationData && (
          <>
            {!runs && (
              <span className="flex items-center gap-1">
                <span
                  className="h-0.5 w-3 rounded"
                  style={{ backgroundColor: c.simulationMedian }}
                />{" "}
                {YEAR_READING_LABELS.simMedian}
                {chartRunIsPreview && (
                  <span className="text-faint ml-0.5">(preview)</span>
                )}
              </span>
            )}
            <span className="flex items-center gap-1">
              <span
                className="h-1.5 w-3 rounded"
                style={{
                  backgroundColor: c.simulationBandMiddle,
                  opacity: 0.3,
                }}
              />{" "}
              {SIMULATION_BAND_NAMES["p25-p75"]}
            </span>
            {shownBand !== "p25-p75" && (
              <span className="flex items-center gap-1">
                <span
                  className="h-1.5 w-3 rounded"
                  style={{
                    backgroundColor:
                      fanBandRange === "p5-p95"
                        ? c.simulationBandOuter
                        : c.simulationBandInner,
                    opacity: fanBandRange === "p5-p95" ? 0.6 : 0.5,
                  }}
                />{" "}
                {SIMULATION_BAND_NAMES[shownBand]}
              </span>
            )}
          </>
        )}
        {chartData.some((d) => Number(d._ssIncome) > 0) && (
          <span className="flex items-center gap-1">
            <span
              className="h-0.5 w-3 rounded"
              style={{ backgroundColor: c.ssMarker }}
            />
            SS Start
          </span>
        )}
        {rmdStartYear != null &&
          chartData.some((d) => Number(d._rmdAmount) > 0) && (
            <span className="flex items-center gap-1">
              <span
                className="h-0.5 w-3 rounded"
                style={{ backgroundColor: c.rmdMarker }}
              />
              Required withdrawals (RMD) start
            </span>
          )}
        {guardrailStyles.map((style) => (
          <span key={style.label} className="flex items-center gap-1">
            <span style={{ color: style.color }}>{style.symbol}</span>
            <span>{style.label}</span>
          </span>
        ))}
        {shortfallEvents.length > 0 && (
          <span className="flex items-center gap-1">
            <span style={{ color: c.shortfallMarker }}>⚠</span>
            Unmet Need
          </span>
        )}
      </div>
    </div>
  );
}
