/** Each Tax Buckets view's groups, as the summary and the hero cards read them, and the At
 *  Retirement header line. */
import { AT_RETIREMENT_SAYS } from "@/lib/config/display-labels/tax-buckets";
import type { DollarBasis } from "@/lib/config/enum-values";
import type { FocusStateValue } from "@/lib/config/focus-topics";
import type { BucketAmounts } from "@/lib/pure/accounts/tax-buckets/accessible-buckets";
import type { RouterOutputs } from "@/lib/trpc";

type Now = RouterOutputs["projection"]["readings"]["getTaxBuckets"];
type AtRetirement =
  RouterOutputs["projection"]["readings"]["getTaxBucketsAtRetirement"];

/** One view's groups as its reading carries them: the amounts in the Dollars toggle's
 *  basis, the accounts' entries in their own dollars. */
export type BucketGroups = {
  household: BucketAmounts;
  buckets: Extract<Now, { leads: "recorded" }>["buckets"];
};

/** No snapshot saved, or no transition left: the reading has no amounts, and the view's
 *  cards show $0. */
const NO_AMOUNTS: BucketGroups = {
  household: { balance: 0, accessible: 0, locked: 0, excluded: 0 },
  buckets: [],
};

/** The view's groups; none while the At Retirement reading is loading or not set up. */
export function viewGroups(
  view: FocusStateValue<"taxBucketsView">,
  now: Now,
  atRetirement: AtRetirement | undefined,
  dollarMode: DollarBasis,
): BucketGroups | null {
  if (view === "now") return now.leads === "none" ? NO_AMOUNTS : now;
  if (atRetirement?.verdict.kind === "noTransition") return NO_AMOUNTS;
  if (atRetirement?.leads !== "baseline") return null;
  const basis = dollarMode === "real" ? "today" : "nominal";
  return {
    household: atRetirement.household[basis],
    buckets: atRetirement.buckets.map(({ key, label, entries, ...b }) => ({
      key,
      label,
      amounts: b[basis],
      entries,
    })),
  };
}

/** The At Retirement header line: the reading's, or the general line while it loads. */
export const atRetirementSentence = (reading: AtRetirement | undefined) =>
  reading?.header ?? AT_RETIREMENT_SAYS.noYear;
