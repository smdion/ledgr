/** Tax Buckets' grouping of Retirement money into its five buckets, with what is accessible
 *  now and locked: the page's hero and the emergency fund reading both call it. */
import {
  isTaxFreeBucket,
  isTripleTaxAdvantaged,
  getAccountTypeConfig,
  hasEarlyAccessRule,
  tracksCostBasis,
} from "@/lib/config/account-types";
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

export type BucketKey =
  "traditional" | "rothIra" | "rothEmployer" | "brokerage" | "hsa";

function bucketKeyFor(entry: AccountAnalysisEntry): BucketKey {
  if (tracksCostBasis(entry.category)) return "brokerage";
  if (isTripleTaxAdvantaged(entry.category)) return "hsa";
  if (!isTaxFreeBucket(entry.taxType)) return "traditional";
  const ordering = getAccountTypeConfig(entry.category).rothOrderingRules;
  return ordering === "basis_first" ? "rothIra" : "rothEmployer";
}
