"use client";

/** Portfolio Quick Look stats panel — derives ATH, streaks, YTD/52w change,
 *  biggest/sharpest gains and losses, volatility, and all-time growth from
 *  the snapshot totals list. Toggles between dollar and percent presentation. */

import { useState, type ReactNode } from "react";
import { Card } from "@/components/ui/card";
import { FigureTile } from "@/components/ui/figure-tile";
import { HelpTip } from "@/components/ui/help-tip";
import { PORTFOLIO_TIPS } from "@/lib/config/display-labels/portfolio-tips";
import { SectionHeading } from "@/components/ui/section-heading";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  formatCurrency,
  formatPercent,
  formatDate,
  TILE_MONEY_DECIMALS,
} from "@/lib/utils/format";
import { gainLossTextColor } from "@/lib/utils/colors";
import { useToday } from "@/lib/hooks/use-today";
import { derivePortfolioQuickLookStats } from "./portfolio-quick-look-stats";

const MODES = [
  { value: "dollar", label: "$" },
  { value: "percent", label: "%" },
] as const;
const GAIN = gainLossTextColor(1);
const LOSS = gainLossTextColor(-1);
const GRID = "grid grid-cols-2 gap-x-6 gap-y-2 md:grid-cols-4";
const money = (v: number) => formatCurrency(v, TILE_MONEY_DECIMALS);
const MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

/** One group: its heading and a row of figures. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <SectionHeading className="mb-1.5">{title}</SectionHeading>
      <div className={GRID}>{children}</div>
    </div>
  );
}

/** A figure; `tone` is the value's gain/loss colour class. */
function Fig({
  name,
  tip,
  tone,
  note,
  children,
}: {
  name: string;
  tip?: string;
  tone?: string;
  note?: ReactNode;
  children: ReactNode;
}) {
  return (
    <FigureTile name={name} tip={tip && <HelpTip text={tip} />} note={note}>
      <span className={tone}>{children}</span>
    </FigureTile>
  );
}

const NOT_ENOUGH = (
  <span className="text-muted text-sm font-normal">Not enough data</span>
);

export function PortfolioQuickLook({
  snapshots,
}: {
  snapshots: { id: number; date: string; total: number }[];
}) {
  const [mode, setMode] = useState<"dollar" | "percent">("dollar");
  const stats = derivePortfolioQuickLookStats(snapshots, useToday());

  if (!stats) return null;

  const isDollar = mode === "dollar";
  const clr = (v: number) => gainLossTextColor(v, "good");
  const sign = (v: number) => (v >= 0 ? "+" : "");
  const fmtPrimary = (dollars: number, percent: number) =>
    isDollar
      ? `${sign(dollars)}${money(dollars)}`
      : `${sign(percent)}${formatPercent(percent / 100, 2)}`;
  const fmtSecondary = (dollars: number, percent: number) =>
    isDollar
      ? `${sign(percent)}${formatPercent(percent / 100, 1)}`
      : `${sign(dollars)}${money(dollars)}`;
  const biggestGain = isDollar
    ? stats.biggestGainDollar
    : stats.biggestGainPercent;
  const biggestLoss = isDollar
    ? stats.biggestLossDollar
    : stats.biggestLossPercent;
  const sharpestGain = isDollar
    ? stats.sharpestGainDollar
    : stats.sharpestGainPercent;
  const sharpestLoss = isDollar
    ? stats.sharpestLossDollar
    : stats.sharpestLossPercent;
  const bestMonth = isDollar ? stats.bestMonthDollar : stats.bestMonthPercent;
  const worstMonth = isDollar
    ? stats.worstMonthDollar
    : stats.worstMonthPercent;
  const fmtMonth = (ym: string) => {
    const [y, m] = ym.split("-");
    return `${MONTHS[Number(m) - 1]} ${y}`;
  };

  return (
    <Card
      title="Portfolio Quick Look"
      className="mb-4"
      headerRight={
        <SegmentedControl
          look="tray-md"
          ariaLabel="Show changes as"
          value={mode}
          onChange={setMode}
          options={MODES}
        />
      }
    >
      <div className="space-y-4">
        <Group title="Performance">
          <Fig name="All-Time High" note={formatDate(stats.ath.date, "medium")}>
            {money(stats.ath.total)}
          </Fig>
          <Fig
            name="vs. Peak"
            tip={PORTFOLIO_TIPS.vsPeak}
            tone={stats.isAtAth ? GAIN : LOSS}
            note={
              !stats.isAtAth &&
              fmtSecondary(stats.athDistance, stats.athDistancePercent)
            }
          >
            {stats.isAtAth
              ? "At all-time high"
              : fmtPrimary(stats.athDistance, stats.athDistancePercent)}
          </Fig>
          <Fig
            name="YTD Change"
            tone={clr(stats.ytdDelta)}
            note={fmtSecondary(stats.ytdDelta, stats.ytdPercent)}
          >
            {fmtPrimary(stats.ytdDelta, stats.ytdPercent)}
          </Fig>
          {stats.weekChange52 != null ? (
            <Fig
              name="52-Week Change"
              tone={clr(stats.weekChange52)}
              note={fmtSecondary(
                stats.weekChange52,
                stats.weekChange52Percent!,
              )}
            >
              {fmtPrimary(stats.weekChange52, stats.weekChange52Percent!)}
            </Fig>
          ) : (
            <Fig name="52-Week Change">{NOT_ENOUGH}</Fig>
          )}
        </Group>

        <Group title="Extremes">
          <Fig
            name="Biggest Gain"
            tone={GAIN}
            note={
              <>
                {formatDate(biggestGain.date, "medium")} ·{" "}
                {fmtSecondary(biggestGain.delta, biggestGain.deltaPct)} over{" "}
                {biggestGain.days}d
              </>
            }
          >
            {fmtPrimary(biggestGain.delta, biggestGain.deltaPct)}
          </Fig>
          <Fig
            name="Biggest Loss"
            tone={LOSS}
            note={
              <>
                {formatDate(biggestLoss.date, "medium")} ·{" "}
                {fmtSecondary(biggestLoss.delta, biggestLoss.deltaPct)} over{" "}
                {biggestLoss.days}d
              </>
            }
          >
            {fmtPrimary(biggestLoss.delta, biggestLoss.deltaPct)}
          </Fig>
          {sharpestGain ? (
            <Fig
              name="Sharpest Gain"
              tip={PORTFOLIO_TIPS.sharpest}
              tone={GAIN}
              note={
                <>
                  {formatDate(sharpestGain.date, "medium")} ·{" "}
                  {fmtPrimary(sharpestGain.delta, sharpestGain.deltaPct)} over{" "}
                  {sharpestGain.days}d
                </>
              }
            >
              {isDollar
                ? `+${money(sharpestGain.delta / sharpestGain.days)}/day`
                : // lint-violation-ok: sharpestGain always has days > 0 (filtered upstream in portfolio-quick-look-stats.ts)
                  `+${formatPercent(sharpestGain.deltaPct / sharpestGain.days / 100, 2)}/day`}
            </Fig>
          ) : (
            <Fig name="Sharpest Gain" tip={PORTFOLIO_TIPS.sharpest}>
              {NOT_ENOUGH}
            </Fig>
          )}
          {sharpestLoss ? (
            <Fig
              name="Sharpest Loss"
              tone={LOSS}
              note={
                <>
                  {formatDate(sharpestLoss.date, "medium")} ·{" "}
                  {fmtPrimary(sharpestLoss.delta, sharpestLoss.deltaPct)} over{" "}
                  {sharpestLoss.days}d
                </>
              }
            >
              {isDollar
                ? `${money(sharpestLoss.delta / sharpestLoss.days)}/day`
                : // lint-violation-ok: sharpestLoss always has days > 0 (filtered upstream in portfolio-quick-look-stats.ts)
                  `${formatPercent(sharpestLoss.deltaPct / sharpestLoss.days / 100, 2)}/day`}
            </Fig>
          ) : (
            <Fig name="Sharpest Loss">{NOT_ENOUGH}</Fig>
          )}
        </Group>

        <Group title="Trends">
          <Fig
            name="Current Streak"
            tone={stats.streakDir === "gain" ? GAIN : LOSS}
            note={
              stats.streakDir === "gain"
                ? `consecutive gain${stats.streak !== 1 ? "s" : ""}`
                : `consecutive loss${stats.streak !== 1 ? "es" : ""}`
            }
          >
            {stats.streak}
          </Fig>
          <Fig
            name="Avg Change"
            tone={clr(stats.avgDelta)}
            note={fmtSecondary(stats.avgDelta, stats.avgDeltaPercent)}
          >
            {fmtPrimary(stats.avgDelta, stats.avgDeltaPercent)}
          </Fig>
          <Fig
            name="Best Month"
            tone={GAIN}
            note={fmtMonth(bestMonth[0] as string)}
          >
            {isDollar
              ? `+${money(bestMonth[1] as number)}`
              : `+${formatPercent((bestMonth[1] as number) / 100, 2)}`}
          </Fig>
          <Fig
            name="Worst Month"
            tone={LOSS}
            note={fmtMonth(worstMonth[0] as string)}
          >
            {isDollar
              ? money(worstMonth[1] as number)
              : formatPercent((worstMonth[1] as number) / 100, 2)}
          </Fig>
        </Group>

        <Group title="Risk & Growth">
          <Fig
            name="Volatility"
            tip={PORTFOLIO_TIPS.volatility}
            note={`per snapshot · Std dev of % changes (~${Math.round(stats.avgDays)}d avg gap)`}
          >
            {formatPercent(stats.volatility / 100, 2)}
          </Fig>
          <Fig
            name="All-Time Growth"
            tip={PORTFOLIO_TIPS.allTimeGrowth}
            tone={clr(stats.allTimeGrowth)}
            note={`Since ${formatDate(stats.firstDate, "medium")} (${stats.totalSnapshots} snapshots)`}
          >
            {fmtPrimary(stats.allTimeGrowth, stats.allTimeGrowthPercent)}
          </Fig>
        </Group>
      </div>
    </Card>
  );
}
