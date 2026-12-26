"use client";

import { useState } from "react";
import { useFocusedState } from "@/lib/hooks/use-focus";
import { trpc } from "@/lib/trpc";
import { useUser, hasPermission } from "@/lib/context/user-context";
import { PageHeader } from "@/components/ui/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { SlidePanel } from "@/components/ui/slide-panel";
import { formatCurrency } from "@/lib/utils/format";
import { viewDeflator } from "@/lib/pure/simulation/dollars";
import type { DollarBasis } from "@/lib/config/enum-values";
import { BulkRothBasisForm } from "./tax-buckets-bulk-basis";
import { TaxBucketKpis } from "./tax-buckets-kpis";
import { TaxBucketSummary, TaxBucketsHeader } from "./tax-buckets-sections";
import { TaxBucketsRetirementNotes } from "./tax-buckets-sections";
import { atRetirementSentence, viewGroups } from "./tax-buckets-groups";
import { StoredDataNotes } from "@/components/ui/stored-data-notes";
import { useTaxBucketsProjection } from "./use-tax-buckets-projection";

export function TaxBucketsContent() {
  const user = useUser();
  const canEdit = hasPermission(user, "performance");

  const [showBulkBasis, setShowBulkBasis] = useState(false);
  // A link to early access opens "At Retirement" (lib/config/focus-topics).
  const [view, setView] = useFocusedState("taxBucketsView", "now");
  // "At Retirement" only: "Now" is already in today's dollars.
  const [dollarMode, setDollarMode] = useState<DollarBasis>("real");

  const breakdown = trpc.projection.readings.getTaxBuckets.useQuery();
  const { data } = breakdown;
  // Profiles resolve as on every engine-backed page (the Plan's, else the active ones). With none,
  // the server reads every contribution account as $0 and overflows the target to brokerage.
  const {
    atRetirementQuery,
    updateRothBasis,
    updateSeparationDate,
    batchUpdateRothBasis,
  } = useTaxBucketsProjection(view, setShowBulkBasis);
  const atRetirement = atRetirementQuery.data;
  const reached =
    view === "atRetirement" && atRetirement?.leads === "baseline"
      ? atRetirement
      : null;

  // An account's entry is in its own dollars; the groups' amounts come in the toggle's basis.
  const deflate = viewDeflator(dollarMode, reached?.prices);
  const fmtEntry = (amount: number) =>
    formatCurrency(
      reached?.verdict.kind === "projected"
        ? deflate(amount, reached.transition.year, "end")
        : amount,
    );

  // No data and no error: the query is paused (offline), still waiting.
  if (queryPending(breakdown) || !data) {
    return (
      <QueryBoundary
        query={breakdown}
        frame={(body) => (
          <div className="p-4 sm:p-6">
            <PageHeader title="Tax buckets & basis" />
            {body}
          </div>
        )}
        fallback={<Skeleton className="h-64" />}
      />
    );
  }

  // Never merge the two views: "At Retirement" renders only once its own
  // reading resolves, so a stale "now" number never passes as projected.
  const groups = viewGroups(view, data, atRetirement, dollarMode);
  const sentence =
    view === "now" ? data.sentence : atRetirementSentence(atRetirement);
  const fmt = (amount: number) => formatCurrency(amount);
  const kpis = { fmt, household: groups?.household, view, now: data };

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <TaxBucketsHeader
        canEdit={canEdit}
        dollarMode={dollarMode}
        sentence={sentence}
        setDollarMode={setDollarMode}
        setShowBulkBasis={setShowBulkBasis}
        setView={setView}
        view={view}
      />
      <TaxBucketsRetirementNotes
        atRetirement={atRetirement}
        isLoading={atRetirementQuery.isLoading}
        view={view}
      />
      <StoredDataNotes notes={data.notes.unknownType} />
      <StoredDataNotes notes={data.notes.owner} />
      <StoredDataNotes notes={data.notes.basis} />

      {view === "now" ? (
        <TaxBucketKpis reading="taxBuckets" {...kpis} />
      ) : (
        <TaxBucketKpis reading="taxBucketsAtRetirement" {...kpis} />
      )}

      <TaxBucketSummary
        groups={groups}
        canEdit={canEdit}
        fmt={fmt}
        fmtEntry={fmtEntry}
        updateRothBasis={updateRothBasis}
        updateSeparationDate={updateSeparationDate}
        view={view}
      />

      <SlidePanel
        isOpen={showBulkBasis}
        onClose={() => setShowBulkBasis(false)}
        title="Update all Roth basis"
      >
        <BulkRothBasisForm
          accounts={data.accounts}
          onSave={(entries) => batchUpdateRothBasis.mutate({ entries })}
          isSaving={batchUpdateRothBasis.isPending}
          error={batchUpdateRothBasis.error?.message ?? null}
        />
      </SlidePanel>
    </div>
  );
}
