/** The Projection chart's year box: words one year reading (`yearReadingsOf`), plus the chart's
 *  own detail lines (reinvested money, why an account was drawn, a strategy event's colour). */
import type { ReactNode } from "react";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import {
  lostMoneyText,
  RAISE_WORDS,
  YEAR_READING_LABELS as L,
} from "@/lib/config/display-labels/retirement-projection";
import { UNMET_PART_LINE, unmetBasisNote } from "@/lib/config/display-labels";
import { SIMULATION_BAND_NAMES } from "@/lib/config/display-labels/simulation-runs";
import { salaryRaisesLabel } from "@/lib/pure/household/raise-rates";
import type { YearRate, YearReading } from "@/lib/pure/retirement/year-reading";
import { TOOLTIP_SURFACE_CLASSES } from "@/components/ui/tooltip";
import type { TooltipLineItem } from "./types";
import { tipColorClass } from "./projection-display";
import { ReinvestedLines } from "./reinvested-lines";
import { RUNS } from "./example-run-lines";

const SECTION = "mt-1 border-t border-white/10 pt-1";

/** A label and its value. The label keeps one line; a long value wraps at its spaces, so a
 *  range's second half drops below its first, right-aligned. */
function Row(props: {
  label: ReactNode;
  value: ReactNode;
  className?: string;
}) {
  return (
    <div className={`flex justify-between gap-4 ${props.className ?? ""}`}>
      <span className="shrink-0 whitespace-nowrap">{props.label}</span>
      <span className="min-w-0 text-right tabular-nums">{props.value}</span>
    </div>
  );
}

const yourRateText = (rate: YearRate) =>
  rate.key === "salaryRaise"
    ? salaryRaisesLabel({ rate: rate.yourRate, perPerson: rate.perPerson })
    : rate.yourRate === null
      ? RAISE_WORDS.followInflation
      : formatPercent(rate.yourRate, 1);

/** The rate table: "Your rate" beside the Simulation's median, which shows once a run has. */
function YearRates({ reading }: { reading: YearReading }) {
  const simulated = reading.simulated !== null;
  const cols = simulated ? "grid-cols-[1fr_auto_auto]" : "grid-cols-[1fr_auto]";
  return (
    <div className={`text-muted ${SECTION} grid ${cols} gap-x-3`}>
      <span />
      <span className="text-right">{L.yourRate}</span>
      {simulated && <span className="text-right">{L.simMedian}</span>}
      {reading.rates.map((rate) => (
        <div key={rate.key} className="contents">
          <span>{L.rates[rate.key]}</span>
          <span className="text-right tabular-nums">{yourRateText(rate)}</span>
          {simulated && (
            <span className="text-right tabular-nums">
              {rate.simMedian === null ? "—" : formatPercent(rate.simMedian, 1)}
            </span>
          )}
        </div>
      ))}
      {reading.simulated?.lostMoneyShare != null && (
        <span className="col-span-full">
          {lostMoneyText(reading.year, reading.simulated.lostMoneyShare)}
        </span>
      )}
    </div>
  );
}

function GapLines({ gap }: { gap: NonNullable<YearReading["gap"]> }) {
  return (
    <div className="mb-1 border-b pb-1">
      <div className="text-muted">A paycheck is gone</div>
      <Row label="In: pay and benefits" value={formatCurrency(gap.payIn)} />
      {gap.fromAccounts > 0 && (
        <Row
          className="text-amber-500"
          label="In: from accounts"
          value={formatCurrency(gap.fromAccounts)}
        />
      )}
      {gap.saved > 0 && (
        <Row
          className="text-green-500"
          label="Out: into accounts (match included)"
          value={formatCurrency(gap.saved)}
        />
      )}
      {gap.spendingCut > 0 && (
        <div className="text-amber-500">
          Spending {formatCurrency(gap.spendingCut)} under budget (you chose not
          to withdraw)
        </div>
      )}
    </div>
  );
}

/** A retirement year's withdrawal, Social Security, RMD and warnings, each only when it applies. */
function FlowLines(props: {
  flows: NonNullable<YearReading["flows"]>;
  reinvested: TooltipLineItem[];
  routingNote: string | null;
}) {
  const { flows: f, reinvested, routingNote } = props;
  const rmdShort = f.rmdShortfall > 0;
  const rmdCls = rmdShort ? "text-red-400" : `${tipColorClass.amber}/70`;
  const caption = "text-caption";
  const amounts = [f.withdrawal, f.socialSecurity, f.rmd, f.qcd];
  if (!f.unmetNeed && !reinvested.length && amounts.every((a) => a <= 0))
    return null;
  return (
    <div className={`space-y-0.5 ${SECTION}`}>
      {f.withdrawal > 0 && (
        <Row
          className={tipColorClass.blue}
          label={L.withdrawal}
          value={`${formatCurrency(f.withdrawal)}/yr`}
        />
      )}
      {routingNote && (
        <div className={`${tipColorClass.gray} text-[11px]`}>{routingNote}</div>
      )}
      {f.unmetNeed && (
        <>
          <Row
            className="font-medium text-red-400"
            label={`⚠ Unmet need${unmetBasisNote(f.unmetNeed.basis)}`}
            value={`-${formatCurrency(f.unmetNeed.amount)}`}
          />
          {(["nonRetirement", "penaltyAvoided"] as const).map((part) => {
            const amount = f.unmetNeed?.[part];
            return amount != null && amount > 0 ? (
              <Row
                key={part}
                className={`${caption} text-red-400/70`}
                label={UNMET_PART_LINE[part]}
                value={formatCurrency(amount)}
              />
            ) : null;
          })}
        </>
      )}
      {f.socialSecurity > 0 && (
        <Row
          className={
            f.socialSecurityStarts
              ? `${tipColorClass.teal} font-medium`
              : `${tipColorClass.teal}/70 ${caption}`
          }
          label={
            f.socialSecurityStarts
              ? "Social Security begins"
              : "Incl. SS income"
          }
          value={`${formatCurrency(f.socialSecurity)}/yr`}
        />
      )}
      {f.rmd > 0 && (
        <div
          className={f.rmdStarts && !rmdShort ? tipColorClass.amber : rmdCls}
        >
          <Row
            className={f.rmdStarts ? "font-medium" : caption}
            label={f.rmdStarts ? "RMDs begin" : "RMD (required withdrawal)"}
            value={formatCurrency(f.rmd)}
          />
          {!rmdShort && (
            <div className="text-micro opacity-80">
              Met in full by your withdrawals.
            </div>
          )}
        </div>
      )}
      {rmdShort && (
        <div className={`${caption} text-red-400/70`}>
          Only {formatCurrency(f.rmd - f.rmdShortfall)} of{" "}
          {formatCurrency(f.rmd)} required met · 25% excise tax risk
        </div>
      )}
      <ReinvestedLines items={reinvested} />
      {f.qcd > 0 && (
        <Row
          className={`${tipColorClass.violet}/70 ${caption}`}
          label="QCD to charity"
          value={formatCurrency(f.qcd)}
        />
      )}
    </div>
  );
}

export function ProjectionYearTooltip(props: {
  reading: YearReading;
  /** The Example runs switch is on: the year box adds the three runs' balances. */
  showRuns: boolean;
  reinvested: TooltipLineItem[];
  routingNote: string | null;
  strategyEvent: { color: string; tooltipText: string } | undefined;
}) {
  const { reading, strategyEvent } = props;
  const { simulated: sim } = reading;
  const runs = props.showRuns ? sim?.exampleRuns : null;
  const purple = tipColorClass.purple;
  return (
    <div
      className={`${TOOLTIP_SURFACE_CLASSES} max-w-xs text-xs`}
      data-reading="year"
    >
      <div className="mb-1 font-medium">{reading.label}</div>
      {reading.gap && <GapLines gap={reading.gap} />}
      {sim && (
        <>
          <Row
            className={purple}
            label={L.simMedian}
            value={formatCurrency(sim.median)}
          />
          <Row
            className={`${purple}/70`}
            label={SIMULATION_BAND_NAMES[sim.band.range]}
            value={`${formatCurrency(sim.band.low)} – ${formatCurrency(sim.band.high)}`}
          />
          {runs &&
            RUNS.map((run) => (
              <Row
                key={run}
                label={L.exampleRuns[run]}
                value={formatCurrency(runs[run])}
              />
            ))}
        </>
      )}
      <Row
        className="font-medium"
        label={L.fixedReturnPlan}
        value={formatCurrency(reading.fixedReturnPlan)}
      />
      <YearRates reading={reading} />
      {reading.flows && (
        <FlowLines
          flows={reading.flows}
          reinvested={props.reinvested}
          routingNote={props.routingNote}
        />
      )}
      {strategyEvent && (
        <Row
          className={`${SECTION} font-medium`}
          label={<span style={{ color: strategyEvent.color }}>Strategy</span>}
          value={
            <span style={{ color: strategyEvent.color }}>
              {strategyEvent.tooltipText}
            </span>
          }
        />
      )}
    </div>
  );
}
