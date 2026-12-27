/** The Tax Buckets "At Retirement" reading: the view's total, accessible and locked amounts, and
 *  each bucket's, at the fixed-return plan's retirement transition. */
import { z } from "zod/v4";
import type {
  DollaredAmounts,
  TaxBucketsAtRetirementReading,
} from "@/lib/pure/accounts/tax-buckets/at-retirement-reading";
import { defineReading } from "@/server/readings/define";
import type {
  EnvelopeParts,
  FigureBuilder,
  FigureId,
  FigureSpec,
} from "@/server/readings/envelope";
import { PORTFOLIO_SENTENCES } from "@/lib/config/display-labels/portfolio-balances";
import {
  projectionMissing,
  snapshotMissing,
} from "@/server/readings/envelopes/missing";
import { ledgr } from "@/server/readings/ledgr-text";
import { TAX_BUCKETS_AT_RETIREMENT_MEANINGS as M } from "@/server/readings/meanings/tax-buckets-at-retirement";

const SHOWN_ON = {
  page: "Tax buckets & basis",
  card: "Total across these buckets",
};
const LOCKED_CARD = { page: "Tax buckets & basis", card: "Locked" };

const nominal = { basis: "fixedReturns", period: "at retirement" } as const;
const today = { ...nominal, dollars: { today: true } } as const;
const SPECS = {
  transitionYear: { meaning: M.transitionYear, basis: "setting" },
  total: { meaning: M.total, ...today },
  totalNominal: { meaning: M.totalNominal, ...nominal },
  accessible: { meaning: M.accessible, ...today },
  accessibleNominal: { meaning: M.accessibleNominal, ...nominal },
  locked: { meaning: M.locked, ...today, shownOn: LOCKED_CARD },
  lockedNominal: { meaning: M.lockedNominal, ...nominal, shownOn: LOCKED_CARD },
  bucket: { meaning: M.bucket, ...today },
  bucketNominal: { meaning: M.bucketNominal, ...nominal },
  bucketAccessible: { meaning: M.bucketAccessible, ...today },
  bucketAccessibleNominal: { meaning: M.bucketAccessibleNominal, ...nominal },
  bucketLocked: { meaning: M.bucketLocked, ...today },
  bucketLockedNominal: { meaning: M.bucketLockedNominal, ...nominal },
  bucketExcluded: { meaning: M.bucketExcluded, ...today },
  bucketExcludedNominal: { meaning: M.bucketExcludedNominal, ...nominal },
} satisfies Record<string, FigureSpec>;
type Name = keyof typeof SPECS;
type F = FigureBuilder<Name>;
type Projected = Extract<TaxBucketsAtRetirementReading, { leads: "baseline" }>;

type Part = keyof DollaredAmounts["today"];
/** Each amount's part and its figure names, today's then nominal. */
const HOUSEHOLD: [Part, Name, Name][] = [
  ["balance", "total", "totalNominal"],
  ["accessible", "accessible", "accessibleNominal"],
  ["locked", "locked", "lockedNominal"],
];
const BUCKET: [Part, Name, Name][] = [
  ["balance", "bucket", "bucketNominal"],
  ["accessible", "bucketAccessible", "bucketAccessibleNominal"],
  ["locked", "bucketLocked", "bucketLockedNominal"],
  ["excluded", "bucketExcluded", "bucketExcludedNominal"],
];

/** The household's figures, then each bucket's, as the page lists them. Each amount is in
 *  today's dollars and, past this year, in the transition year's own too. */
function figuresOf(r: Projected, f: F): FigureId[] {
  const later = r.verdict.kind === "projected";
  const dollars = { yearOf: r.transition.year };
  const amounts = (parts: typeof BUCKET, of: DollaredAmounts, row?: string) =>
    parts.flatMap(([part, today, nominal]) => {
      const extra = row ? { row: ledgr(row) } : {};
      return [
        f.money(today, of.today[part], extra),
        ...(later
          ? [f.money(nominal, of.nominal[part], { ...extra, dollars })]
          : []),
      ];
    });
  return [
    f.year("transitionYear", r.transition),
    ...amounts(HOUSEHOLD, r.household),
    ...r.buckets.flatMap((b) =>
      amounts(
        // A bucket's part with no single owner is sent only when it holds money.
        BUCKET.filter(
          ([part]) => part !== "excluded" || b.nominal.excluded > 0,
        ),
        b,
        b.label,
      ),
    ),
  ];
}

function atRetirementParts(
  r: TaxBucketsAtRetirementReading,
  f: F,
): EnvelopeParts {
  const leavesOut = [
    ledgr(
      "Each account's own balance and Roth basis, and the Now view: only the household's and each bucket's totals are sent.",
    ),
  ];
  // The sentence quotes a year only, no name or amount: it is Ledgr's own.
  const pageSays = { template: ledgr(r.sentence), figures: [] };
  // The envelope sends each note as untrusted: a note can quote an account name.
  const notes = [...r.notes, ...r.nowNotes];
  if (r.leads === "none")
    return {
      asOf: null,
      pageSays,
      answers: [],
      missing:
        r.verdict.kind === "notSetUp"
          ? [projectionMissing(r.verdict.why)]
          : r.verdict.kind === "noSnapshot"
            ? [snapshotMissing(PORTFOLIO_SENTENCES.noSnapshot)]
            : [],
      notes,
      leavesOut,
    };
  return {
    asOf: null,
    pageSays,
    answers: [{ basis: "fixedReturns", leads: true, figures: figuresOf(r, f) }],
    notes,
    leavesOut,
  };
}

export const taxBucketsAtRetirement = defineReading({
  key: "taxBucketsAtRetirement",
  procedure: "projection.readings.getTaxBucketsAtRetirement",
  shownOn: SHOWN_ON,
  figures: SPECS,
  tool: {
    name: "tax_buckets_at_retirement",
    answers:
      "Call this for how much Retirement money the fixed-return plan holds at the household's retirement transition, how much of it can be taken out then with no early-withdrawal penalty and how much is locked, in total and per tax bucket, as the Tax Buckets page's At Retirement view shows them. Each bucket figure's `row` names its bucket.",
    notFor:
      "It doesn't give today's amounts: tax_buckets does. It doesn't give the nest egg or the end balance: nest_egg does.",
    input: z.strictObject({}),
    // No input: the server reads the active profiles.
    args: () => undefined,
  },
  read: () => ({ now: new Date(0) }),
  envelope: atRetirementParts,
});
