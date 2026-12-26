import Link from "next/link";
import { KpiCard } from "@/components/retirement-projection/kpi-card";
import { FocusTarget } from "@/components/ui/focus-target";
import { PORTFOLIO_SENTENCES } from "@/lib/config/display-labels/portfolio-balances";
import type { FocusStateValue } from "@/lib/config/focus-topics";
import type { RouterOutputs } from "@/lib/trpc";
import type { BucketGroups } from "./tax-buckets-groups";

/** "Now" with no portfolio snapshot: what is missing, and the page that takes it. */
function NoSnapshot() {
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
          <KpiCard label="Total across these buckets" reading={reading}>
            <div className="text-primary text-xl font-bold tabular-nums">
              {fmt(household.balance)}
            </div>
          </KpiCard>
          <KpiCard
            label={
              view === "now" ? "Accessible now" : "Accessible at retirement"
            }
            tooltip={[
              `Money you can take out ${when} with no early-withdrawal penalty. Tax can still apply. A conversion still in its 5 years locks the money behind it.`,
            ]}
          >
            <div className="text-xl font-bold text-green-600 tabular-nums">
              {fmt(household.accessible)}
            </div>
          </KpiCard>
          <KpiCard
            label="Locked"
            tooltip={[
              `Money an early withdrawal ${when} would pay a penalty on. Each account below shows its own rate.`,
            ]}
          >
            <div className="text-xl font-bold text-amber-600 tabular-nums">
              {fmt(household.locked)}
            </div>
          </KpiCard>
        </FocusTarget>
      )}
    </>
  );
}
