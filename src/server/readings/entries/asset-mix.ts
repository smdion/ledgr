/** The asset mix reading: what the funds hold against the target mix, Benchmarks' card. */
import { z } from "zod/v4";
import { COMPOSITION_BUCKET_LABELS } from "@/lib/config/display-labels";
import { GROWTH_CHOICE_NAME } from "@/lib/config/display-labels/growth-choice";
import type {
  AssetMixReading,
  AssetMixVerdict,
  MixLine,
} from "@/lib/pure/investments/asset-mix-reading";
import type { Missing } from "@/lib/pure/readings/reading-state";
import { formatPercent, formatPoints } from "@/lib/utils/format";
import {
  REBALANCE_TEXT,
  rebalanceHeadline,
} from "@/lib/pure/investments/rebalance-words";
import { defineReading } from "@/server/readings/define";
import type {
  Answer,
  EnvelopeParts,
  FigureBuilder,
  FigureId,
} from "@/server/readings/envelope";
import { ledgr, where, type LedgrText } from "@/server/readings/ledgr-text";
import { ASSET_MIX_MEANINGS as M } from "@/server/readings/meanings/asset-mix";

const SHOWN_ON = { page: "Benchmarks", card: "Your Mix vs Your Target" };
const CARD = {
  page: ledgr(SHOWN_ON.page),
  card: ledgr(SHOWN_ON.card),
};

/** The holdings' amounts, in today's dollars. */
const today = { today: true } as const;
const PERIOD = "at the latest prices";
const SPECS = {
  glidePath: { meaning: M.glidePath, basis: "setting" },
  glidePathUsable: { meaning: M.glidePathUsable, basis: "setting" },
  total: {
    meaning: M.total,
    basis: "recorded",
    dollars: today,
    period: PERIOD,
  },
  known: {
    meaning: M.known,
    basis: "recorded",
    dollars: today,
    period: PERIOD,
  },
  unknown: {
    meaning: M.unknown,
    basis: "recorded",
    dollars: today,
    period: PERIOD,
  },
  knownShare: { meaning: M.knownShare, basis: "recorded" },
  inNoAssetClass: {
    meaning: M.inNoAssetClass,
    basis: "recorded",
    dollars: today,
    period: PERIOD,
  },
  moveTotal: {
    meaning: M.moveTotal,
    basis: "recorded",
    dollars: today,
    period: PERIOD,
  },
  unvalued: { meaning: M.unvalued, basis: "recorded" },
  valuedFrom: { meaning: M.valuedFrom, basis: "recorded" },
  valuedTo: { meaning: M.valuedTo, basis: "recorded" },
  row: { meaning: M.row, basis: "recorded" },
  rowValue: {
    meaning: M.rowValue,
    basis: "recorded",
    dollars: today,
    period: PERIOD,
  },
  rowShare: { meaning: M.rowShare, basis: "recorded" },
  rowTarget: { meaning: M.rowTarget, basis: "setting" },
  rowDrift: { meaning: M.rowDrift, basis: "recorded" },
  rowOutside: { meaning: M.rowOutside, basis: "recorded" },
  outsideCount: { meaning: M.outsideCount, basis: "recorded" },
  outsideClass: { meaning: M.outsideClass, basis: "recorded" },
  outsideGap: { meaning: M.outsideGap, basis: "recorded" },
} as const;
type F = FigureBuilder<keyof typeof SPECS>;

/** The verdict in Ledgr's words, as Milestones' rebalance check reaches it. */
const VERDICT_SAYS: Record<AssetMixVerdict, string> = {
  withinBands: "Every asset class is within its rebalancing band.",
  outsideBands: "At least one asset class is outside its rebalancing band.",
  noTarget:
    "The active Retirement Profile gives no target today (its growth choice isn't made, its glide path can't be used, or no primary person has an age), so there is nothing to rebalance toward.",
  notEnoughKnown:
    "Too little of the money has a known fund mix to judge: suggest no trades.",
  noHoldings: "No linked fund holdings are counted yet.",
};

/** No target for want of an age: no person is marked primary. */
const NO_PRIMARY_PERSON: Missing<LedgrText> = {
  key: "primaryPerson",
  label: ledgr("Primary person"),
  status: "notEntered",
  says: ledgr(
    "No person is marked primary in Settings → General: People, so there is no age to read the glide path's target at.",
  ),
  enterOn: where("Settings", "General", "People"),
};

/** What the reading can't give, by verdict; a missing target names its cause (`age` null: no
 *  primary person). */
function missingOf(
  verdict: AssetMixVerdict,
  age: number | null,
): Missing<LedgrText>[] {
  const mix = (
    key: string,
    label: string,
    status: Missing["status"],
    says: string,
    card = SHOWN_ON.card,
  ): Missing<LedgrText>[] => [
    {
      key,
      label: ledgr(label),
      status,
      says: ledgr(says),
      enterOn: { page: CARD.page, card: ledgr(card) },
    },
  ];
  if (verdict === "noHoldings")
    return mix(
      "holdings",
      "Fund holdings",
      "notEntered",
      VERDICT_SAYS.noHoldings,
      "What You Hold Now",
    );
  if (verdict === "noTarget" && age === null) return [NO_PRIMARY_PERSON];
  if (verdict === "noTarget")
    return [
      {
        key: "targetMix",
        label: ledgr("Glide path"),
        status: "notSetUp",
        says: ledgr(VERDICT_SAYS.noTarget),
        enterOn: where("Profiles", GROWTH_CHOICE_NAME),
      },
    ];
  if (verdict === "notEnoughKnown")
    return mix(
      "knownMix",
      "Fund mix",
      "notEnoughKnown",
      VERDICT_SAYS.notEnoughKnown,
    );
  return [];
}

/** A class's name in Ledgr's words: its number, which the notes tie to the typed name. */
const classWords = (n: number | undefined) => `asset class ${n ?? "?"}`;

/** One row of the card's table, a leading answer: name, dollars, share, target, drift, band. */
function rowAnswer(
  row: string,
  line: Pick<
    MixLine,
    "value" | "share" | "targetPct" | "drift" | "outsideBand"
  >,
  note: string | undefined,
  f: F,
): Answer {
  return {
    basis: "recorded",
    leads: true,
    ...(note !== undefined && { verdict: ledgr(note) }),
    figures: [
      f.text("row", ledgr(row)),
      f.money("rowValue", line.value),
      f.text("rowShare", ledgr(formatPercent(line.share, 1))),
      ...(line.targetPct === null
        ? []
        : [f.text("rowTarget", ledgr(formatPercent(line.targetPct, 0)))]),
      ...(line.drift === null
        ? []
        : [f.text("rowDrift", ledgr(formatPoints(line.drift, true)))]),
      f.yesNo("rowOutside", line.outsideBand),
    ],
  };
}

/** The card's rows as answers: each fund category and shared class, then each class no fund
 *  category reaches. Every row of a class carries its number. */
function rowAnswers(r: AssetMixReading, f: F): Answer[] {
  const numberOf = (id: number | null) =>
    r.classes.find((c) => c.assetClassId === id)?.number;
  const fromCard = r.lines.map((line) => {
    if (line.kind === "class")
      return rowAnswer(
        `${classWords(numberOf(line.assetClassId))} (${line.buckets.map((b) => COMPOSITION_BUCKET_LABELS[b]).join(" + ")})`,
        line,
        undefined,
        f,
      );
    const label = COMPOSITION_BUCKET_LABELS[line.bucket];
    const number = numberOf(line.assetClassId);
    return rowAnswer(
      number === undefined ? label : `${label} (${classWords(number)})`,
      line,
      line.targetNote === "shared"
        ? "Its asset class takes other categories too: the class's own row carries the target."
        : line.targetNote === "none"
          ? "Counts toward no asset class, so no target. Benchmarks links it to one."
          : undefined,
      f,
    );
  });
  const unreached = r.classes
    .filter((c) => c.buckets.length === 0)
    .map((c) =>
      rowAnswer(
        `${classWords(c.number)} (no fund category counts toward it)`,
        c,
        undefined,
        f,
      ),
    );
  return [...fromCard, ...unreached];
}

/** The whole-mix answer: the verdict and step, then the totals and where the target comes from. */
function mixAnswer(r: AssetMixReading, f: F, said: FigureId[]): Answer {
  const { totals, accounts, target, valuedBetween, moveTotal } = r;
  const step = r.unnamed.suggestion ? ` ${r.unnamed.suggestion}` : "";
  const figures: FigureId[] = [
    f.money("total", totals.total),
    f.money("known", totals.known),
    f.money("unknown", totals.unknown),
    f.rate("knownShare", totals.knownShare),
    f.money("inNoAssetClass", totals.inNoAssetClass),
    f.count("unvalued", accounts.unvaluedHoldings),
    ...said,
    f.text("glidePath", ledgr(target.glidePath.label)),
    f.yesNo("glidePathUsable", target.glidePath.mixIssue === "none"),
    ...(valuedBetween
      ? [
          f.date("valuedFrom", valuedBetween.from),
          f.date("valuedTo", valuedBetween.to),
        ]
      : []),
    ...(moveTotal === null ? [] : [f.money("moveTotal", moveTotal)]),
  ];
  return {
    basis: "recorded",
    leads: true,
    verdict: ledgr(`${VERDICT_SAYS[r.verdict.kind]}${step}`),
    figures,
  };
}

/** The page's rebalance sentence with its count, classes and gaps cited as figures. */
function pageSaysOf(r: AssetMixReading, f: F) {
  const { outside, sentence } = r.unnamed;
  if (outside.length === 0) return { template: ledgr(sentence), figures: [] };
  const cited: FigureId[] = [];
  const cite = (id: FigureId) => {
    cited.push(id);
    return `{${id}}`;
  };
  const template = rebalanceHeadline(outside, {
    count: (n) => cite(f.count("outsideCount", n)),
    name: (name) => cite(f.text("outsideClass", ledgr(name))),
    gap: (share) =>
      cite(f.text("outsideGap", ledgr(REBALANCE_TEXT.gap(share)))),
  });
  return { template: ledgr(template), figures: cited };
}

function assetMixParts(r: AssetMixReading, f: F): EnvelopeParts {
  const empty = r.verdict.kind === "noHoldings";
  const pageSays = pageSaysOf(r, f);
  const { profile, pickNote, source } = r.target.glidePath;
  // Ledgr's words name a class "asset class N" and the profile by role; typed names go out as
  // untrusted notes only.
  return {
    asOf: null,
    pageSays,
    scope: ledgr(
      "The counted accounts' fund holdings, as Benchmarks shows them: SimpleFIN accounts not linked to a Ledgr account are left out so no money counts twice.",
    ),
    answers: empty
      ? []
      : [mixAnswer(r, f, pageSays.figures), ...rowAnswers(r, f)],
    missing: missingOf(r.verdict.kind, r.target.age),
    notes: [
      ...(profile
        ? [
            `The glide path is from the Retirement Profile named: ${profile.name}`,
          ]
        : []),
      ...(source
        ? [
            `The glide path is based on ${source.publisher}, ${source.product}: ${source.document}, ${source.date}.`,
          ]
        : []),
      ...(pickNote === null ? [] : [pickNote]),
      ...r.classes.map((c) => `${classWords(c.number)} is named: ${c.name}`),
    ],
    leavesOut: [
      ...(r.unnamed.note ? [ledgr(r.unnamed.note)] : []),
      ledgr(
        "The mix's expected return, fund costs and account fees: Benchmarks shows them.",
      ),
    ],
  };
}

export const assetMix = defineReading({
  key: "assetMix",
  procedure: "projection.readings.getAssetMix",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "asset_mix",
    answers:
      "Call this for the household's investments: the asset mix, allocation, rebalancing or investment strategy. It gives each fund category's share against its target and whether the mix is outside its rebalancing band, with what to sell and buy.",
    notFor:
      "It doesn't say whether retirement is on track: retirement_verdict does.",
    input: z.strictObject({}),
    // No input: the household's own holdings.
    args: () => undefined,
  },
  // No Simulation figure here, so no run's age is counted from the instant.
  read: () => ({ now: new Date(0) }),
  envelope: assetMixParts,
});
