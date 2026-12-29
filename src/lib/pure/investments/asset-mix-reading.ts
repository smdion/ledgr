/**
 * The asset mix reading: what the funds hold against the target mix, as Benchmarks' "Your Mix vs
 * Your Target" shows it, with the Milestones rebalance check's verdict and next step. The page
 * and the chat word it; neither works out a mix share or a drift.
 */
import type { CompositionBucket } from "@/lib/config/enum-values";
import { investing } from "@/lib/pure/advice/milestones/investing";
import type { GlidePathKey } from "@/lib/constants/glide-path";
import type { MixIssue } from "@/lib/pure/simulation/growth-model";
import type { MixSource } from "@/lib/config/published-mix";
import type { FundMix } from "@/lib/pure/investments/fund-facts";
import {
  outsideClasses,
  outsideRebalanceBand,
} from "@/lib/pure/investments/rebalance-words";
import { milestoneHoldings } from "@/lib/pure/advice/milestones/input";
import type { MilestoneResult } from "@/lib/pure/advice/milestones/milestones.types";
import { safeDivide, sumBy } from "@/lib/utils/math";

type HoldingsOverview = Parameters<typeof milestoneHoldings>[0];

/** The parts of the holdings overview the reading reads. */
export type AssetMixOverview = Pick<HoldingsOverview, "cost"> & {
  age: number | null;
  /** The active Retirement Profile's glide path the target comes from: the profile (null with
   *  none), its growth choice (null until it is made), and the note on a stored choice this
   *  version can't read (null when it reads). */
  targetGlidePath: {
    key: GlidePathKey | null;
    label: string;
    mixIssue: MixIssue;
    /** The published mix it follows; null for the household's own numbers. */
    source: MixSource | null;
    profile: { id: number; name: string } | null;
    pickNote: string | null;
  };
  allocation: {
    total: number;
    unknown: number;
    rows: {
      assetClassId: number;
      name: string;
      buckets: readonly CompositionBucket[];
      value: number;
      targetPct: number | null;
    }[];
    unmapped: { bucket: CompositionBucket; value: number }[];
    categories: {
      bucket: CompositionBucket;
      value: number;
      assetClassId: number | null;
    }[];
  };
  accounts: {
    label: string;
    total: number;
    accountType?: string | null;
    holdings: {
      securityId: number | null;
      name: string | null;
      symbol: string | null;
      value?: number;
      facts: {
        expenseRatio: { value: number } | null;
        composition: FundMix | null;
      };
      valuedOn: string;
    }[];
  }[];
  unlinkedAccounts: { label: string; total: number }[];
  unvalued: unknown[];
};

type Compared = {
  value: number;
  share: number;
  targetPct: number | null;
  /** Share less target; null with no target. */
  drift: number | null;
  /** Outside the rebalancing band (the Milestones rule); false with no target. */
  outsideBand: boolean;
};

/** One fund category's row: its target only when its asset class takes it alone. */
export type CategoryLine = Compared & {
  kind: "category";
  bucket: CompositionBucket;
  assetClassId: number | null;
  className: string | null;
  /** "shared": its class takes other categories too; "none": it counts toward no class. */
  targetNote: "shared" | "none" | null;
};

/** An asset class that takes several categories, after its last one, with its target. */
export type ClassLine = Compared & {
  kind: "class";
  assetClassId: number;
  className: string;
  buckets: readonly CompositionBucket[];
};

export type MixLine = CategoryLine | ClassLine;

function compared(value: number, known: number, target: number | null) {
  const share = safeDivide(value, known, 0);
  return {
    value,
    share,
    targetPct: target,
    drift: target === null ? null : share - target,
    outsideBand: target !== null && outsideRebalanceBand(share, target),
  };
}

/** The card's rows, in its order: each category, then a shared class after its last one. */
function mixLines(
  { rows, categories }: AssetMixOverview["allocation"],
  known: number,
) {
  const classOf = new Map(rows.map((r) => [r.assetClassId, r]));
  return categories.flatMap((c): MixLine[] => {
    const cls =
      c.assetClassId === null ? undefined : classOf.get(c.assetClassId);
    const shared = cls !== undefined && cls.buckets.length > 1;
    const line: CategoryLine = {
      kind: "category",
      bucket: c.bucket,
      assetClassId: cls?.assetClassId ?? null,
      className: cls?.name ?? null,
      targetNote: !cls ? "none" : shared ? "shared" : null,
      ...compared(c.value, known, cls && !shared ? cls.targetPct : null),
    };
    if (!shared || cls.buckets.at(-1) !== c.bucket) return [line];
    return [
      line,
      {
        kind: "class",
        assetClassId: cls.assetClassId,
        className: cls.name,
        buckets: cls.buckets,
        ...compared(cls.value, known, cls.targetPct),
      },
    ];
  });
}

/** The verdict: nothing held, no target, too little known, or the bands' answer. */
function verdictKind(
  o: AssetMixOverview,
  status: MilestoneResult["status"],
): AssetMixVerdict {
  if (o.allocation.total <= 0) return "noHoldings";
  if (o.allocation.rows.every((r) => r.targetPct === null)) return "noTarget";
  if (status === "reached") return "withinBands";
  return status === "behind" ? "outsideBands" : "notEnoughKnown";
}

export type AssetMixVerdict =
  "noHoldings" | "noTarget" | "notEnoughKnown" | "withinBands" | "outsideBands";

/** The earliest and latest day the counted holdings are valued at; null with none. */
function valuedBetween(o: AssetMixOverview) {
  const days = o.accounts.flatMap((a) => a.holdings.map((h) => h.valuedOn));
  if (days.length === 0) return null;
  days.sort((a, b) => a.localeCompare(b));
  return { from: days[0]!, to: days.at(-1)! };
}

/** One asset class, numbered in the allocation's order: the name is what a person typed. */
export type ClassRow = Compared & {
  number: number;
  assetClassId: number;
  name: string;
  buckets: readonly CompositionBucket[];
};

const rebalanceOf = (o: Parameters<typeof milestoneHoldings>[0]) =>
  investing({ holdings: milestoneHoldings(o) }).find(
    (r) => r.id === "rebalance",
  )!;

export function assetMixReadingOf(o: AssetMixOverview) {
  const { total, unknown, unmapped } = o.allocation;
  const known = total - unknown;
  const rebalance = rebalanceOf(o);
  // The same check with each class named "asset class N": words with no typed name in them.
  const unnamedOverview = {
    ...o,
    allocation: {
      ...o.allocation,
      rows: o.allocation.rows.map((r, i) => ({
        ...r,
        name: `asset class ${i + 1}`,
      })),
    },
  };
  const unnamed = rebalanceOf(unnamedOverview);
  const unnamedHoldings = milestoneHoldings(unnamedOverview);
  const hasTarget = o.allocation.rows.some((r) => r.targetPct !== null);
  return {
    topic: "assetMix" as const,
    /** The target comes from the profile's glide path; "none" when there is no target. */
    leads: hasTarget ? ("glidePath" as const) : ("none" as const),
    verdict: { kind: verdictKind(o, rebalance.status) },
    when: null,
    /** The rebalance milestone's headline, as Milestones shows it. */
    sentence: rebalance.headline,
    /** Its next step (what to sell and buy), or null. */
    suggestion: rebalance.nextStep,
    moveTotal: rebalance.impact?.amount ?? null,
    note: rebalance.note,
    target: {
      glidePath: o.targetGlidePath,
      /** The primary person's age the target is read at. */
      age: o.age,
    },
    totals: {
      total,
      known,
      unknown,
      knownShare: safeDivide(known, total, 0),
      inNoAssetClass: sumBy(unmapped, (u) => u.value),
    },
    lines: mixLines(o.allocation, known),
    /** Every active asset class, with the ones no fund category reaches. */
    classes: o.allocation.rows.map((r, i): ClassRow => ({
      number: i + 1,
      assetClassId: r.assetClassId,
      name: r.name,
      buckets: r.buckets,
      ...compared(r.value, known, r.targetPct),
    })),
    /** The headline, next step and note with every class named "asset class N". */
    unnamed: {
      sentence: unnamed.headline,
      /** The classes the sentence names, each with its gap: the sentence's numbers. */
      outside:
        unnamed.status === "behind" && unnamedHoldings
          ? outsideClasses(unnamedHoldings.classes)
          : [],
      suggestion: unnamed.nextStep,
      note: unnamed.note,
    },
    valuedBetween: valuedBetween(o),
    accounts: {
      counted: o.accounts.map((a) => ({ label: a.label, total: a.total })),
      notLinked: o.unlinkedAccounts.map((a) => ({
        label: a.label,
        total: a.total,
      })),
      unvaluedHoldings: o.unvalued.length,
    },
  };
}

export type AssetMixReading = ReturnType<typeof assetMixReadingOf>;
