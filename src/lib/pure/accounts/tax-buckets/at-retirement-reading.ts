/**
 * Tax Buckets' "At Retirement" reading: the view's hero figures and each bucket's, grouped
 * (groupedBuckets), in today's dollars and in the transition year's own. The page reads it.
 */
import {
  AT_RETIREMENT_SAYS as SAYS,
  type BucketKey,
} from "@/lib/config/display-labels/tax-buckets";
import { viewDeflator, type PlanPrices } from "@/lib/pure/simulation/dollars";
import type { ProjectionNotConfigured } from "@/lib/pure/simulation/not-configured";
import {
  planYear,
  type PlanPerson,
  type PlanYear,
} from "@/lib/utils/plan-year";
import { groupedBuckets, type BucketAmounts } from "./accessible-buckets";
import type { AccountAnalysisEntry } from "./tax-bucket-analysis";
import type { computeTaxBucketProjection } from "./tax-bucket-projection";

type Projection = ReturnType<typeof computeTaxBucketProjection>;

/** One group in today's dollars and in the transition year's own. */
export type DollaredAmounts = { today: BucketAmounts; nominal: BucketAmounts };

export type TaxBucketsAtRetirementReading = {
  topic: "taxBucketsAtRetirement";
  when: null;
  sentence: string;
  /** The page's header line: the sentence, or the view's general line while it has no year. */
  header: string;
  /** The view's own notes: an account with no projected row, a stale Roth basis. They can
   *  quote an account's name. */
  notes: string[];
  /** The "now" view's notes on rows it leaves out; the chat sends them after `notes`. */
  nowNotes: string[];
} & (
  | {
      leads: "none";
      verdict: { kind: "notSetUp"; why: ProjectionNotConfigured | null };
    }
  /** No transition left: the reading has no amounts. */
  | {
      leads: "none";
      verdict: { kind: "noTransition" };
    }
  | {
      leads: "baseline";
      verdict: { kind: "projected" | "startsThisYear" };
      transition: PlanYear;
      household: DollaredAmounts;
      /** The buckets the page shows (each holding an account), in its order, with each
       *  account's projected entry in the transition year's own dollars. */
      buckets: (DollaredAmounts & {
        key: BucketKey;
        label: string;
        entries: AccountAnalysisEntry[];
      })[];
      /** What the page's Dollars toggle deflates each account's entry by. */
      prices: PlanPrices | null;
    }
);

/** The reading over the "At Retirement" projection and the "now" view's notes. */
export function taxBucketsAtRetirementReadingOf(input: {
  projection: Projection | null;
  prices: PlanPrices | null;
  notConfigured: ProjectionNotConfigured | null;
  people: readonly PlanPerson[];
  notes: readonly string[];
}): TaxBucketsAtRetirementReading {
  const { projection } = input;
  const base = { topic: "taxBucketsAtRetirement", when: null } as const;
  const none = {
    sentence: `${SAYS.noTransition.message}. ${SAYS.noTransition.hint}`,
    header: SAYS.noYear,
    notes: [],
    nowNotes: [...input.notes],
  };
  if (!projection)
    return {
      ...base,
      ...none,
      leads: "none",
      verdict: { kind: "notSetUp", why: input.notConfigured },
    };
  const year = projection.transitionYear;
  if (year === null)
    return {
      ...base,
      ...none,
      leads: "none",
      verdict: { kind: "noTransition" },
    };
  const starts = projection.retirementStartsThisYear;
  // As the page's Dollars toggle: the last working year's closing balances, deflated; today's
  // balances when retirement starts this year.
  const deflate = viewDeflator("real", starts ? null : input.prices);
  const dollared = (a: BucketAmounts): DollaredAmounts => ({
    today: {
      balance: deflate(a.balance, year, "end"),
      accessible: deflate(a.accessible, year, "end"),
      locked: deflate(a.locked, year, "end"),
      excluded: deflate(a.excluded, year, "end"),
    },
    nominal: a,
  });
  const grouped = groupedBuckets(projection.entries);
  const sentence = starts ? SAYS.startsThisYear(year) : SAYS.projected(year);
  return {
    ...base,
    leads: "baseline",
    verdict: { kind: starts ? "startsThisYear" : "projected" },
    sentence,
    header: sentence,
    transition: planYear(year, input.people),
    household: dollared(grouped.household),
    buckets: grouped.buckets.map(({ amounts, ...bucket }) => ({
      ...bucket,
      ...dollared(amounts),
    })),
    prices: input.prices,
    notes: [
      ...(projection.unmatchedAccountNames.length > 0
        ? [SAYS.unmatched(projection.unmatchedAccountNames.join(", "))]
        : []),
      ...(projection.staleBasisAccountNames.length > 0
        ? [SAYS.staleBasis(projection.staleBasisAccountNames.join(", "))]
        : []),
    ],
    nowNotes: [...input.notes],
  };
}
