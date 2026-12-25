/**
 * Tax Buckets' "At Retirement" reading: the view's hero figures and each bucket's, grouped as
 * the page groups them (buildBuckets), in today's dollars and in the transition year's own.
 */
import {
  AT_RETIREMENT_SAYS as SAYS,
  BUCKET_KEYS,
  BUCKET_META,
  type BucketKey,
} from "@/lib/config/display-labels/tax-buckets";
import { viewDeflator, type PlanPrices } from "@/lib/pure/simulation/dollars";
import type { ProjectionNotConfigured } from "@/lib/pure/simulation/not-configured";
import {
  planYear,
  type PlanPerson,
  type PlanYear,
} from "@/lib/utils/plan-year";
import { buildBuckets } from "./accessible-buckets";
import type { computeTaxBucketProjection } from "./tax-bucket-projection";

type Projection = ReturnType<typeof computeTaxBucketProjection>;

/** One group's balance, the part accessible at retirement, the locked part, and the part with
 *  no single owner among the people that the split leaves out. */
export type BucketAmounts = {
  balance: number;
  accessible: number;
  locked: number;
  excluded: number;
};
/** One group in today's dollars and in the transition year's own. */
export type DollaredAmounts = { today: BucketAmounts; nominal: BucketAmounts };

export type TaxBucketsAtRetirementReading = {
  topic: "taxBucketsAtRetirement";
  when: null;
  sentence: string;
  /** The page's notes: an account with no projected row, a stale Roth basis, and the "now"
   *  view's notes on rows it leaves out. They can quote an account's name. */
  notes: string[];
} & (
  | {
      leads: "none";
      verdict:
        | { kind: "notSetUp"; why: ProjectionNotConfigured | null }
        | { kind: "noTransition" };
    }
  | {
      leads: "baseline";
      verdict: { kind: "projected" | "startsThisYear" };
      transition: PlanYear;
      household: DollaredAmounts;
      /** The buckets the page shows (each holding an account), in its order. */
      buckets: (DollaredAmounts & { key: BucketKey; label: string })[];
    }
);

/** The reading over the page's own "At Retirement" query and the "now" view's notes. */
export function taxBucketsAtRetirementReadingOf(input: {
  projection: Projection | null;
  prices: PlanPrices | null;
  notConfigured: ProjectionNotConfigured | null;
  people: readonly PlanPerson[];
  notes: readonly string[];
}): TaxBucketsAtRetirementReading {
  const { projection } = input;
  const base = { topic: "taxBucketsAtRetirement", when: null } as const;
  const none = `${SAYS.noTransition.message}. ${SAYS.noTransition.hint}`;
  if (!projection)
    return {
      ...base,
      leads: "none",
      verdict: { kind: "notSetUp", why: input.notConfigured },
      sentence: none,
      notes: [...input.notes],
    };
  const year = projection.transitionYear;
  if (year === null)
    return {
      ...base,
      leads: "none",
      verdict: { kind: "noTransition" },
      sentence: none,
      notes: [...input.notes],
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
  const grouped = buildBuckets(projection.entries);
  return {
    ...base,
    leads: "baseline",
    verdict: { kind: starts ? "startsThisYear" : "projected" },
    sentence: starts ? SAYS.startsThisYear(year) : SAYS.projected(year),
    transition: planYear(year, input.people),
    household: dollared({
      balance: grouped.householdTotal,
      accessible: grouped.householdAccessible,
      locked: grouped.householdLocked,
      excluded: grouped.householdExcluded,
    }),
    buckets: BUCKET_KEYS.flatMap((key) => {
      const b = grouped.buckets.get(key);
      if (!b || b.entries.length === 0) return [];
      return [
        {
          key,
          label: BUCKET_META[key].label,
          ...dollared({
            balance: b.balance,
            accessible: b.accessibleNow,
            locked: b.locked,
            excluded: b.excluded,
          }),
        },
      ];
    }),
    notes: [
      ...(projection.unmatchedAccountNames.length > 0
        ? [SAYS.unmatched(projection.unmatchedAccountNames.join(", "))]
        : []),
      ...(projection.staleBasisAccountNames.length > 0
        ? [SAYS.staleBasis(projection.staleBasisAccountNames.join(", "))]
        : []),
      ...input.notes,
    ],
  };
}
