import Link from "next/link";
import { FigureTile } from "@/components/ui/figure-tile";
import { FocusTarget } from "@/components/ui/focus-target";
import { PORTFOLIO_SENTENCES } from "@/lib/config/display-labels/portfolio-balances";
import type { FocusStateValue } from "@/lib/config/focus-topics";
import type { RouterOutputs } from "@/lib/trpc";
import type { BucketGroups } from "./tax-buckets-groups";

/** A view with no portfolio snapshot: what is missing, and the page that takes it. */
export function NoSnapshot() {
  const link = "Portfolio page";
  const [before, after] = PORTFOLIO_SENTENCES.noSnapshot.split(link);
  return (
    <p className="text-muted text-sm">
      {before}
      <Link
        href="/portfolio"
        className="text-blue-700 underline dark:text-blue-300"
      >
        {link}
      </Link>
      {after}
    </p>
  );
}

export type TaxBucketKpisProps = {
  /** The "Now" reading, which says whether a snapshot is saved. */
  now: RouterOutputs["projection"]["readings"]["getTaxBuckets"];
  fmt: (amount: number) => string;
  household: BucketGroups["household"] | undefined;
  reading: "taxBuckets" | "taxBucketsAtRetirement";
  view: FocusStateValue<"taxBucketsView">;
};

/** The hero figures (the buckets' total, accessible and locked amounts), or for "Now" with
 *  no snapshot the line in their place. */
export function TaxBucketKpis({
  now,
  fmt,
  household,
  reading,
  view,
}: TaxBucketKpisProps) {
  if (view === "now" && now.leads === "none") return <NoSnapshot />;
  const when = view === "now" ? "today" : "at retirement";
  return (
    <>
      {/* Shown only once the view has amounts, so it never shows zeroed cards
          while loading or with nothing to read. */}
      {household && (
        <FocusTarget
          topic="earlyAccess"
          className="grid grid-cols-2 gap-3 md:grid-cols-3"
        >
          <FigureTile boxed name="Total across these buckets" reading={reading}>
            {fmt(household.balance)}
          </FigureTile>
          <FigureTile
            boxed
            tone="green"
            name={
              view === "now" ? "Accessible now" : "Accessible at retirement"
            }
            help={[
              `Money you can take out ${when} with no early-withdrawal penalty. Tax can still apply. Money converted to a Roth account counts as locked until 59½.`,
            ]}
          >
            {fmt(household.accessible)}
          </FigureTile>
          <FigureTile
            boxed
            tone="amber"
            name="Locked"
            help={[
              `Money an early withdrawal ${when} would pay a penalty on. Each account below shows its own rate.`,
            ]}
          >
            {fmt(household.locked)}
          </FigureTile>
        </FocusTarget>
      )}
    </>
  );
}
