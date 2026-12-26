/** Tax Buckets' grouping of Retirement money into its five buckets, with what is accessible
 *  now and locked: the two Tax Buckets readings (through groupedBuckets) and the emergency
 *  fund reading call it. */
import {
  isTaxFreeBucket,
  isTripleTaxAdvantaged,
  getAccountTypeConfig,
  hasEarlyAccessRule,
  tracksCostBasis,
} from "@/lib/config/account-types";
import {
  BUCKET_KEYS,
  BUCKET_META,
  type BucketKey,
} from "@/lib/config/display-labels/tax-buckets";
import { penaltyFreePrefixAmount } from "@/lib/pure/accounts/early-access";
import type { AccountAnalysisEntry } from "./tax-bucket-analysis";

/** Groups every entry into the 5 buckets across both people ("Now" and "At
 *  Retirement"). A type with no early-access rule counts as accessible. Other
 *  entries with no owner among the people are left out of the split, called out. */
export function buildBuckets(entries: AccountAnalysisEntry[]) {
  const buckets = new Map<
    BucketKey,
    {
      balance: number;
      accessibleNow: number;
      locked: number;
      excluded: number;
      entries: AccountAnalysisEntry[];
    }
  >();
  for (const entry of entries) {
    const key = bucketKeyFor(entry);
    if (!buckets.has(key)) {
      buckets.set(key, {
        balance: 0,
        accessibleNow: 0,
        locked: 0,
        excluded: 0,
        entries: [],
      });
    }
    const b = buckets.get(key)!;
    b.balance += entry.balance;
    b.entries.push(entry);
    if (entry.slices.length > 0) {
      // Accessible = the leading contiguous run of penalty-free slices, the
      // engine's own penaltyFreePrefixAmount: an unseasoned conversion blocks
      // penalty-free slices behind it.
      const accessibleNow = penaltyFreePrefixAmount(entry.slices);
      b.accessibleNow += accessibleNow;
      b.locked += entry.balance - accessibleNow;
    } else if (hasEarlyAccessRule(entry.category, "none")) {
      // No early-access gate: all of it is penalty-free, as the engine has it.
      b.accessibleNow += entry.balance;
    } else {
      b.excluded += entry.balance;
    }
  }
  let householdTotal = 0;
  let householdAccessible = 0;
  let householdLocked = 0;
  let householdExcluded = 0;
  for (const b of buckets.values()) {
    householdTotal += b.balance;
    householdAccessible += b.accessibleNow;
    householdLocked += b.locked;
    householdExcluded += b.excluded;
  }

  return {
    buckets,
    householdTotal,
    householdAccessible,
    householdLocked,
    householdExcluded,
  };
}

/** One group's balance, the part accessible, the locked part, and the part with no single
 *  owner among the people that the split leaves out. */
export type BucketAmounts = {
  balance: number;
  accessible: number;
  locked: number;
  excluded: number;
};

/** The household's amounts, then each bucket that holds an account, in the page's order. */
export function groupedBuckets(entries: AccountAnalysisEntry[]) {
  const grouped = buildBuckets(entries);
  return {
    household: {
      balance: grouped.householdTotal,
      accessible: grouped.householdAccessible,
      locked: grouped.householdLocked,
      excluded: grouped.householdExcluded,
    } satisfies BucketAmounts,
    buckets: BUCKET_KEYS.flatMap((key) => {
      const b = grouped.buckets.get(key);
      if (!b || b.entries.length === 0) return [];
      const amounts: BucketAmounts = {
        balance: b.balance,
        accessible: b.accessibleNow,
        locked: b.locked,
        excluded: b.excluded,
      };
      return [
        { key, label: BUCKET_META[key].label, amounts, entries: b.entries },
      ];
    }),
  };
}

function bucketKeyFor(entry: AccountAnalysisEntry): BucketKey {
  if (tracksCostBasis(entry.category)) return "brokerage";
  if (isTripleTaxAdvantaged(entry.category)) return "hsa";
  if (!isTaxFreeBucket(entry.taxType)) return "traditional";
  const ordering = getAccountTypeConfig(entry.category).rothOrderingRules;
  return ordering === "basis_first" ? "rothIra" : "rothEmployer";
}
