/** Tax Buckets' "Now" reading: the latest snapshot's Retirement money, accessible now and locked,
 *  in total and per bucket, grouped as the page shows it. */
import { NOW_SAYS } from "@/lib/config/display-labels/tax-buckets";
import { groupedBuckets } from "./accessible-buckets";
import type { AccountAnalysisEntry } from "./tax-bucket-analysis";

export type TaxBucketsReading = {
  topic: "taxBuckets";
  when: null;
  /** The page's header line, the same with or without a snapshot. */
  sentence: string;
  /** Every Retirement account part, in the snapshot's order: the bulk basis form lists them. */
  accounts: AccountAnalysisEntry[];
  /** The rows the view leaves out or reads as $0, one list per note box. They can quote an
   *  account's name. */
  notes: { unknownType: string[]; owner: string[]; basis: string[] };
} & (
  | ({ leads: "recorded"; verdict: { kind: "recorded" } } & ReturnType<
      typeof groupedBuckets
    >)
  /** No portfolio snapshot saved: no amounts to read. */
  | {
      leads: "none";
      verdict: { kind: "noSnapshot" };
      household: null;
      buckets: [];
    }
);

/** The reading over the "Now" breakdown (services/tax/tax-bucket-breakdown.ts), and whether a
 *  portfolio snapshot is saved at all. */
export function taxBucketsReadingOf(
  now: {
    accounts: AccountAnalysisEntry[];
    unknownTypeNotes: string[];
    ownerNotes: string[];
    basisNotes: string[];
  },
  hasSnapshot: boolean,
): TaxBucketsReading {
  const base = {
    topic: "taxBuckets" as const,
    when: null,
    sentence: NOW_SAYS,
    accounts: now.accounts,
    notes: {
      unknownType: now.unknownTypeNotes,
      owner: now.ownerNotes,
      basis: now.basisNotes,
    },
  };
  if (!hasSnapshot)
    return {
      ...base,
      leads: "none",
      verdict: { kind: "noSnapshot" },
      household: null,
      buckets: [],
    };
  return {
    ...base,
    leads: "recorded",
    verdict: { kind: "recorded" },
    ...groupedBuckets(now.accounts),
  };
}
