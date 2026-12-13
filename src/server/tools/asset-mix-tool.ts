/** The chat's asset mix tool: the one asset mix reading, what the funds hold against the target
 *  mix, as Benchmarks and the Milestones rebalance check show it. */
import { z } from "zod/v4";
import { COMPOSITION_BUCKET_LABELS } from "@/lib/config/display-labels";
import type {
  AssetMixReading,
  MixLine,
} from "@/lib/pure/investments/asset-mix-reading";
import { figure, RATES, table, type Meaning } from "./figures";
import { LABEL_LIMIT, untrusted } from "./privacy";
import { defineTool } from "./registry";

const TARGET =
  "The target share for the asset class at the primary person's age today, from `target.source`'s glide path. Null: this row has no target of its own (`targetNote`).";

const M = {
  source: {
    label: "Target from",
    means:
      'Where the target comes from. "current": the household\'s own target mix today, set on Benchmarks. "retirement": the retirement Simulation\'s glide path, read because no target mix today is set (or it names a removed asset class).',
    glossary: "Target mix",
  },
  stale: {
    label: "Target mix today names a removed class",
    means:
      "True: the household's target mix today names an asset class that no longer exists, so the retirement Simulation's glide path is read until it is edited.",
  },
  total: {
    label: "Counted holdings",
    means:
      "Dollars in the counted accounts' fund holdings, priced at the latest close (else as the institution reported). Uninvested cash outside a fund position is not in it.",
  },
  known: {
    label: "Mix known",
    means:
      "The part of the counted holdings whose fund mix is known: every share in `lines` is of this.",
  },
  unknown: {
    label: "Mix not known",
    means:
      "Dollars in funds without a known mix, left out of every share. Benchmarks asks for a stand-in fund or the fund's facts.",
  },
  knownShare: {
    label: "Share with a known mix",
    means: "Mix known divided by counted holdings.",
  },
  inNoAssetClass: {
    label: "In no asset class",
    means:
      "Dollars in fund categories that count toward no asset class, so no target covers them. They are inside Mix known.",
  },
  moveTotal: {
    label: "Rebalance amount",
    means:
      "The dollars the suggestion moves (the larger of what it sells and what it buys). Null: nothing to move.",
  },
  unvalued: {
    label: "Holdings with no value",
    means:
      "Counted holdings with no price and no reported value: left out of every figure here, never counted as $0.",
  },
} satisfies Record<string, Meaning>;

const LINE_LEGEND = {
  value: { label: "Dollars", means: "Dollars in this row today." },
  share: { label: "Share", means: "This row's share of Mix known." },
  targetPct: { label: "Target", means: TARGET, glossary: "Target mix" },
  drift: {
    label: "Off target by",
    means:
      "Share less Target, worked out by Ledgr: above zero is over target. Null with no target.",
  },
  outsideBand: {
    label: "Outside the rebalancing band",
    means:
      "True when off target by more than 5 points, or by more than 25% of a target of 5% or more (the Milestones rebalance check). False with no target. With the verdict notEnoughKnown it covers only the money whose mix is known: suggest no trade from it.",
  },
} satisfies Partial<Record<string, Meaning>>;

const ACCOUNT_LEGEND = {
  total: { label: "Dollars", means: "The account's counted fund holdings." },
} satisfies Partial<Record<string, Meaning>>;

/** One row of Benchmarks' card, named the way the card names it. */
function lineOf(line: MixLine) {
  const compared = {
    value: line.value,
    share: line.share,
    targetPct: line.targetPct,
    drift: line.drift,
    outsideBand: line.outsideBand,
  };
  if (line.kind === "class")
    return {
      row: line.buckets.map((b) => COMPOSITION_BUCKET_LABELS[b]).join(" + "),
      assetClass: untrusted(line.className, LABEL_LIMIT),
      ...compared,
    };
  return {
    row: COMPOSITION_BUCKET_LABELS[line.bucket],
    assetClass:
      line.className === null ? null : untrusted(line.className, LABEL_LIMIT),
    targetNote:
      line.targetNote === "shared"
        ? "Its asset class takes other categories too: the class's own row carries the target."
        : line.targetNote === "none"
          ? "Counts toward no asset class, so no target. Benchmarks links it to one."
          : null,
    ...compared,
  };
}

const accountsOf = (rows: AssetMixReading["accounts"]["counted"]) =>
  table(
    ACCOUNT_LEGEND,
    rows.map((a) => ({
      label: untrusted(a.label, LABEL_LIMIT),
      total: a.total,
    })),
  );

export const assetMix = defineTool({
  name: "asset_mix",
  description:
    "Call this for the household's investments: the asset mix, allocation, rebalancing or investment strategy. retirement_verdict doesn't answer these. Lead with `pageSays`, Ledgr's own words, and give `suggestion` (what to sell and buy) when it isn't null. `verdict`: withinBands, outsideBands, noTarget (no target is set: say so), notEnoughKnown (the shares cover only `totals.knownShare` of the money: say so, and suggest no trades from `lines`) or noHoldings (no linked fund holdings are counted yet: say that). `lines` are Benchmarks' rows with each share, target and drift already worked out: don't compute your own. A target mix today is the household's choice: never call its difference from the Simulation's glide path a mismatch. Each figure carries its meaning.",
  input: z.strictObject({}),
  procedure: "projection.readings.getAssetMix",
  args: () => undefined,
  shape: (reading) => ({
    ready: true as const,
    rates: RATES,
    pageSays: reading.sentence,
    leads: reading.leads,
    verdict: reading.verdict.kind,
    suggestion: reading.suggestion,
    moveTotal: figure(reading.moveTotal, M.moveTotal),
    note: reading.note,
    target: {
      source: figure(reading.target.source, M.source),
      currentTargetStale: figure(reading.target.currentTargetStale, M.stale),
    },
    totals: {
      total: figure(reading.totals.total, M.total),
      known: figure(reading.totals.known, M.known),
      unknown: figure(reading.totals.unknown, M.unknown),
      knownShare: figure(reading.totals.knownShare, M.knownShare),
      inNoAssetClass: figure(reading.totals.inNoAssetClass, M.inNoAssetClass),
    },
    lines: table(LINE_LEGEND, reading.lines.map(lineOf)),
    valuedBetween: reading.valuedBetween,
    accounts: {
      counted: accountsOf(reading.accounts.counted),
      notLinked: accountsOf(reading.accounts.notLinked),
      unvaluedHoldings: figure(reading.accounts.unvaluedHoldings, M.unvalued),
    },
    notIncluded: [
      "SimpleFIN accounts not linked to a Ledgr account (accounts.notLinked): left out so no money counts twice.",
      "The mix's expected return, fund costs and account fees: Benchmarks shows them.",
    ],
  }),
});
