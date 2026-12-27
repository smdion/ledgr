import type { FocusStateValue } from "@/lib/config/focus-topics";
import type { DollarBasis } from "@/lib/config/enum-values";
import * as LABELS from "@/lib/config/display-labels/tax-buckets";
import type { trpc } from "@/lib/trpc";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { HelpTip } from "@/components/ui/help-tip";
import { DollarsPills } from "@/components/retirement-projection/projection-card/dollars-pills";
import { AccountDetailRow } from "./tax-buckets-account-row";
import type { BucketGroups } from "./tax-buckets-groups";
import { PageHeader } from "@/components/ui/page-header";
import { Tabs } from "@/components/ui/tabs";
import type { Dispatch, SetStateAction } from "react";

export type TaxBucketSummaryProps = {
  groups: BucketGroups | null;
  canEdit: boolean;
  fmt: (amount: number) => string;
  /** Words an account's entry, which is in its own dollars, in the toggle's basis. */
  fmtEntry: (amount: number) => string;
  updateRothBasis: ReturnType<
    typeof trpc.taxBuckets.updateRothBasis.useMutation
  >;
  updateSeparationDate: ReturnType<
    typeof trpc.taxBuckets.updateSeparationDate.useMutation
  >;
  view: FocusStateValue<"taxBucketsView">;
};

/** The household bucket summary, with each bucket's expandable per-account detail. */
export function TaxBucketSummary({
  groups,
  canEdit,
  fmt,
  fmtEntry,
  updateRothBasis,
  updateSeparationDate,
  view,
}: TaxBucketSummaryProps) {
  return (
    <>
      {/* Household-first bucket summary + expandable per-account detail */}
      {groups !== null &&
        groups.buckets.map(({ key, amounts: b, entries }) => {
          const meta = LABELS.BUCKET_META[key];
          const hasSplit = b.accessible > 0 || b.locked > 0 || b.excluded > 0;

          return (
            <Card
              key={key}
              title={
                <span className="inline-flex items-center gap-1">
                  {meta.label}
                  {meta.helpText && <HelpTip text={meta.helpText} />}
                </span>
              }
              headerRight={
                <span className="text-lg font-semibold tabular-nums">
                  {fmt(b.balance)}
                </span>
              }
            >
              {hasSplit && (
                <div className="text-caption flex flex-wrap gap-4">
                  <span className="flex items-center gap-1">
                    <Badge color="green">
                      {view === "now"
                        ? "accessible now"
                        : "accessible at retirement"}
                    </Badge>
                    <span className="tabular-nums">{fmt(b.accessible)}</span>
                  </span>
                  <span className="flex items-center gap-1">
                    <Badge color="amber">locked</Badge>
                    <span className="tabular-nums">{fmt(b.locked)}</span>
                  </span>
                  {b.excluded > 0 && (
                    <span className="text-faint">
                      +{fmt(b.excluded)} in accounts with no single owner among
                      the household&apos;s people, not included in this split
                    </span>
                  )}
                </div>
              )}

              <details className="group mt-3">
                <summary className="text-caption text-muted cursor-pointer select-none">
                  Per-account detail ({entries.length})
                </summary>
                <div className="mt-3 space-y-4">
                  {entries.map((entry) => (
                    <AccountDetailRow
                      key={`${entry.performanceAccountId}-${entry.taxType}-${entry.ownerPersonId}`}
                      entry={entry}
                      view={view}
                      fmt={fmtEntry}
                      canEdit={canEdit && view === "now"}
                      onSaveRothBasis={(v) =>
                        updateRothBasis.mutate({
                          performanceAccountId: entry.performanceAccountId!,
                          ownerPersonId: entry.ownerPersonId!,
                          ...v,
                        })
                      }
                      onSaveSeparationDate={(date) =>
                        updateSeparationDate.mutate({
                          performanceAccountId: entry.performanceAccountId!,
                          separationDate: date,
                        })
                      }
                    />
                  ))}
                </div>
              </details>
            </Card>
          );
        })}
    </>
  );
}

export type TaxBucketsHeaderProps = {
  canEdit: boolean;
  dollarMode: DollarBasis;
  /** The view's header line, as its reading words it. */
  sentence: string;
  setDollarMode: Dispatch<SetStateAction<DollarBasis>>;
  setShowBulkBasis: Dispatch<SetStateAction<boolean>>;
  setView: (value: FocusStateValue<"taxBucketsView">) => void;
  view: FocusStateValue<"taxBucketsView">;
};

/** The page header, with the bulk basis button, and the Now / At Retirement tabs. */
export function TaxBucketsHeader({
  canEdit,
  dollarMode,
  sentence,
  setDollarMode,
  setShowBulkBasis,
  setView,
  view,
}: TaxBucketsHeaderProps) {
  return (
    <>
      <PageHeader title="Tax buckets & basis" subtitle={sentence}>
        {canEdit && view === "now" && (
          <button
            type="button"
            onClick={() => setShowBulkBasis(true)}
            className="bg-primary dark:text-surface-primary rounded px-3 py-1.5 text-sm text-white"
          >
            Update all basis
          </button>
        )}
      </PageHeader>

      {/* "Now" / "At Retirement" toggle — two clearly-labeled tabs, never a
          silent switch. Default "now"; "at retirement" only fetches the
          (heavier, cache-backed) projection once selected. */}
      <div className="border-subtle flex items-center justify-between border-b">
        <Tabs
          look="underline-neutral"
          value={view}
          onChange={setView}
          tabs={[
            { value: "now", label: "Now" },
            { value: "atRetirement", label: "At Retirement" },
          ]}
        />
        {/* Only meaningful for "At Retirement" — "Now" figures are already
            today's dollars, so deflating them is a no-op there. */}
        {view === "atRetirement" && (
          <div className="mb-1">
            <DollarsPills
              dollarMode={dollarMode}
              setDollarMode={setDollarMode}
            />
          </div>
        )}
      </div>
    </>
  );
}
