/** What each figure of the asset mix reading means, in Benchmarks' words. The rebalancing band's
 *  numbers are written from REBALANCE_BANDS, never typed. */
import { REBALANCE_BANDS } from "@/lib/config/milestones";
import { formatPercent } from "@/lib/utils/format";
import type { Meaning } from "@/server/tools/figures";

const POINTS = formatPercent(REBALANCE_BANDS.absolute, 0).replace(
  "%",
  " points",
);
const RELATIVE = formatPercent(REBALANCE_BANDS.relative, 0);
const RELATIVE_FROM = formatPercent(REBALANCE_BANDS.relativeMinTarget, 0);

/** The CALCULATIONS.md row of the asset mix. */
const ROW = "HH-72";

/** Where a target comes from, in words. */
export const TARGET_SOURCE_SAYS = {
  current:
    "The household's own target mix today, set on Benchmarks, read at the primary person's age.",
  retirement:
    "The retirement Simulation's glide path, read at the primary person's age because no target mix today is set (or it names a removed asset class).",
} as const;

export const ASSET_MIX_MEANINGS = {
  targetSource: {
    label: "Target from",
    means:
      "Where the target comes from: the household's target mix today, or else the retirement Simulation's glide path. The household's target mix is its own choice: never call its difference from the glide path a mismatch.",
    glossary: "Target mix",
    calculation: ROW,
  },
  staleTarget: {
    label: "Target mix today names a removed class",
    means:
      "Yes: the household's target mix today names an asset class that no longer exists, so the retirement Simulation's glide path is read until it is edited.",
    calculation: ROW,
  },
  total: {
    label: "Counted holdings",
    means:
      "Dollars in the counted accounts' fund holdings, priced at the latest close (else as the institution reported). Uninvested cash outside a fund position is not in it.",
    calculation: ROW,
  },
  known: {
    label: "Mix known",
    means:
      "The part of the counted holdings whose fund mix is known: every share in the rows is of this.",
    calculation: ROW,
  },
  unknown: {
    label: "Mix not known",
    means:
      "Dollars in funds without a known mix, left out of every share. Benchmarks asks for a stand-in fund or the fund's facts.",
    calculation: ROW,
  },
  knownShare: {
    label: "Share with a known mix",
    means: "Mix known divided by counted holdings.",
    calculation: ROW,
  },
  inNoAssetClass: {
    label: "In no asset class",
    means:
      "Dollars in fund categories that count toward no asset class, so no target covers them. They are inside Mix known.",
    calculation: ROW,
  },
  moveTotal: {
    label: "Rebalance amount",
    means:
      "The dollars the suggestion moves (the larger of what it sells and what it buys).",
    calculation: ROW,
  },
  unvalued: {
    label: "Holdings with no value",
    means:
      "Counted holdings with no price and no reported value: left out of every figure here, never counted as zero.",
    calculation: ROW,
  },
  valuedFrom: {
    label: "Oldest valuation",
    means: "The earliest day any counted holding is valued at.",
    calculation: ROW,
  },
  valuedTo: {
    label: "Latest valuation",
    means: "The latest day any counted holding is valued at.",
    calculation: ROW,
  },
  row: {
    label: "Row",
    means:
      "A row of Benchmarks' card: a fund category, or an asset class that takes several categories. Each class is named asset class and its number; the notes give each name.",
    calculation: ROW,
  },
  rowValue: {
    label: "Dollars",
    means: "Dollars in this row today.",
    calculation: ROW,
  },
  rowShare: {
    label: "Share",
    means: "This row's share of Mix known.",
    calculation: ROW,
  },
  rowTarget: {
    label: "Target",
    means:
      "The target share for the row's asset class at the primary person's age today. A row with no target of its own has no Target.",
    glossary: "Target mix",
    calculation: ROW,
  },
  rowDrift: {
    label: "Off target by",
    means:
      "Share less Target, in percentage points, worked out by Ledgr: above zero is over target.",
    calculation: ROW,
  },
  rowOutside: {
    label: "Outside the rebalancing band",
    means: `Yes when the row is off target by more than ${POINTS}, or by more than ${RELATIVE} of a target of ${RELATIVE_FROM} or more (the Milestones rebalance check). No with no target. When the mix known is too small to judge, it covers only the money whose mix is known: suggest no trades from it.`,
    calculation: ROW,
  },
  outsideCount: {
    label: "Asset classes outside the band",
    means:
      "How many asset classes the Milestones rebalance check finds outside the rebalancing band.",
    calculation: ROW,
  },
  outsideClass: {
    label: "Asset class outside the band",
    means: "An asset class the rebalance check finds outside its band.",
    calculation: ROW,
  },
  outsideGap: {
    label: "Gap to target",
    means:
      "How far that asset class is from its target, in percentage points, as the page words it: the sentence says over or under.",
    calculation: ROW,
  },
} satisfies Record<string, Meaning>;
