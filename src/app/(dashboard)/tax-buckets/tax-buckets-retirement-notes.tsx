import { NoRetirementData } from "@/components/retirement/no-retirement-data";
import { Callout } from "@/components/ui/callout";
import { EmptyState } from "@/components/ui/empty-state";
import { NotConfiguredNotice } from "@/components/ui/not-configured-notice";
import { QueryBoundary } from "@/components/ui/query-boundary";
import { Skeleton } from "@/components/ui/skeleton";
import { AT_RETIREMENT_SAYS as SAYS } from "@/lib/config/display-labels/tax-buckets";
import type { FocusStateValue } from "@/lib/config/focus-topics";
import { NoSnapshot } from "./tax-buckets-kpis";
import type { useTaxBucketsProjection } from "./use-tax-buckets-projection";

export type TaxBucketsRetirementNotesProps = {
  query: ReturnType<typeof useTaxBucketsProjection>["atRetirementQuery"];
  view: FocusStateValue<"taxBucketsView">;
};

/** The At Retirement view's loading and failed states, why it has no amounts, and its notes. */
export function TaxBucketsRetirementNotes({
  query,
  view,
}: TaxBucketsRetirementNotesProps) {
  if (view !== "atRetirement") return null;
  const reading = query.data;
  if (!reading)
    return (
      <QueryBoundary query={query} fallback={<Skeleton className="h-24" />} />
    );
  if (reading.leads === "baseline")
    return reading.notes.length > 0 ? (
      <Callout tone="warn" className="[&_p+p]:mt-1">
        {reading.notes.map((note) => (
          <p key={note}>{note}</p>
        ))}
      </Callout>
    ) : null;
  const { verdict } = reading;
  if (verdict.kind === "noSnapshot") return <NoSnapshot />;
  if (verdict.kind === "notSetUp")
    return verdict.why ? (
      <NotConfiguredNotice reason={verdict.why} />
    ) : (
      <NoRetirementData />
    );
  return (
    <EmptyState
      message={SAYS.noTransition.message}
      hint={SAYS.noTransition.hint}
    />
  );
}
