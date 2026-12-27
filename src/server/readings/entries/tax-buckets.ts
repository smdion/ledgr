/** The Tax Buckets "Now" reading: the latest snapshot's Retirement money, accessible now and
 *  locked, in total and per tax bucket. */
import { z } from "zod/v4";
import { PORTFOLIO_SENTENCES } from "@/lib/config/display-labels/portfolio-balances";
import type { BucketAmounts } from "@/lib/pure/accounts/tax-buckets/accessible-buckets";
import type { TaxBucketsReading } from "@/lib/pure/accounts/tax-buckets/now-reading";
import { defineReading } from "@/server/readings/define";
import type {
  EnvelopeParts,
  FigureBuilder,
  FigureId,
  FigureSpec,
} from "@/server/readings/envelope";
import { snapshotMissing } from "@/server/readings/envelopes/missing";
import { ledgr } from "@/server/readings/ledgr-text";
import { TAX_BUCKETS_MEANINGS as M } from "@/server/readings/meanings/tax-buckets";

const SHOWN_ON = {
  page: "Tax buckets & basis",
  card: "Total across these buckets",
};
const LOCKED_CARD = { page: "Tax buckets & basis", card: "Locked" };

const SPECS = {
  total: { meaning: M.total, basis: "recorded" },
  accessible: { meaning: M.accessible, basis: "recorded" },
  locked: { meaning: M.locked, basis: "recorded", shownOn: LOCKED_CARD },
  bucket: { meaning: M.bucket, basis: "recorded" },
  bucketAccessible: { meaning: M.bucketAccessible, basis: "recorded" },
  bucketLocked: { meaning: M.bucketLocked, basis: "recorded" },
  bucketExcluded: { meaning: M.bucketExcluded, basis: "recorded" },
} satisfies Record<string, FigureSpec>;
type Name = keyof typeof SPECS;
type F = FigureBuilder<Name>;

/** Each amount's part and its figure name. */
const HOUSEHOLD: [keyof BucketAmounts, Name][] = [
  ["balance", "total"],
  ["accessible", "accessible"],
  ["locked", "locked"],
];
const BUCKET: [keyof BucketAmounts, Name][] = [
  ["balance", "bucket"],
  ["accessible", "bucketAccessible"],
  ["locked", "bucketLocked"],
  ["excluded", "bucketExcluded"],
];

/** The household's figures, then each bucket's, as the page lists them. */
function figuresOf(
  r: Extract<TaxBucketsReading, { leads: "recorded" }>,
  f: F,
): FigureId[] {
  return f.during("in the latest snapshot", () => [
    ...HOUSEHOLD.map(([part, name]) => f.money(name, r.household[part])),
    ...r.buckets.flatMap((b) =>
      // A bucket's part with no single owner is sent only when it holds money.
      BUCKET.filter(
        ([part]) => part !== "excluded" || b.amounts.excluded > 0,
      ).map(([part, name]) =>
        f.money(name, b.amounts[part], { row: ledgr(b.label) }),
      ),
    ),
  ]);
}

function nowParts(r: TaxBucketsReading, f: F): EnvelopeParts {
  return {
    asOf: null,
    // The sentence quotes no name or amount: it is Ledgr's own.
    pageSays: { template: ledgr(r.sentence), figures: [] },
    answers:
      r.leads === "recorded"
        ? [{ basis: "recorded", leads: true, figures: figuresOf(r, f) }]
        : [],
    missing:
      r.leads === "none"
        ? [snapshotMissing(PORTFOLIO_SENTENCES.noSnapshot)]
        : [],
    // The envelope sends each note as untrusted: a note can quote an account name.
    notes: [...r.notes.unknownType, ...r.notes.owner, ...r.notes.basis],
    leavesOut: [
      ledgr(
        "Each account's own balance and Roth basis, and the At Retirement view: only the household's and each bucket's totals are sent.",
      ),
    ],
  };
}

export const taxBuckets = defineReading({
  key: "taxBuckets",
  procedure: "projection.readings.getTaxBuckets",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "tax_buckets",
    answers:
      "Call this for how much Retirement money the latest snapshot holds, how much of it can be taken out today with no early-withdrawal penalty and how much is locked, in total and per tax bucket, as the Tax Buckets page's Now view shows them. Each bucket figure's `row` names its bucket.",
    notFor:
      "It doesn't give the amounts at retirement: tax_buckets_at_retirement does. It doesn't give every account's balance: portfolio_balances does.",
    input: z.strictObject({}),
    args: () => undefined,
  },
  read: () => ({ now: new Date(0) }),
  envelope: nowParts,
});
