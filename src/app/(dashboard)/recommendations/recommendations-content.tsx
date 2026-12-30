"use client";

/** Recommendations page body: the top few first, then the rest by area. */
import { PageHeader } from "@/components/ui/page-header";
import { ViewNote } from "@/components/ui/view-note";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Disclaimer } from "@/components/ui/disclaimer";
import { CardQueryBoundary, queryPending } from "@/components/dashboard/utils";
import { useRecommendations } from "@/lib/hooks/use-recommendations";
import { RECOMMENDATION_AREAS } from "@/lib/config/recommendations";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  RecommendationRow,
  URGENCY_STYLE,
  UrgencyIcon,
} from "@/components/recommendations/recommendation-row";
import {
  BalancedColumns,
  type ColumnItem,
} from "@/components/ui/balanced-columns";
import { DismissControls } from "@/components/recommendations/dismiss-controls";
import { formatDate } from "@/lib/utils/format";
import { useRecommendationDismissals } from "@/lib/hooks/use-recommendation-dismissals";
import {
  retirementValue,
  type Recommendation,
} from "@/lib/pure/advice/recommendations";
import { useDashboardProjection } from "@/lib/hooks/use-dashboard-projection";
import type { EngineYearProjection } from "@/lib/pure/engine/types";
import type { MilestoneResult } from "@/lib/pure/advice/milestones/milestones.types";

/** How many lead the page before the full list. */
const TOP_COUNT = 3;

/** Whether a plan year saves: a working year, or a retirement year with work months. */
const savesIn = (y: EngineYearProjection) =>
  y.phase === "accumulation" || y.workShare !== undefined;

export function RecommendationsContent() {
  const advice = useRecommendations();
  const { recommendations, dismissed, results } = advice;
  // A recommendation from a milestone links back to it.
  const milestoneOf = new Map(
    results.map((m) => [m.id, { id: m.id, title: m.title }]),
  );
  // A yearly amount in retirement terms, at the return rates of the plan's years that save.
  const planYears = useDashboardProjection().data?.result?.projectionByYear;
  const saving = (planYears ?? []).filter(savesIn);
  const firstRetired = planYears?.find((y) => y.phase === "decumulation");
  const retirementOf = (r: Recommendation) => {
    const amount = retirementValue(
      r,
      saving.map((y) => y.annualizedReturnRate),
    );
    if (amount === null || firstRetired === undefined) return null;
    return { amount: Math.round(amount / 100) * 100, year: firstRetired.year };
  };
  const fromOf = (r: Recommendation) =>
    r.source === "ledgr" ? null : (milestoneOf.get(r.id) ?? null);
  const dismissals = useRecommendationDismissals();
  /** Dismiss/snooze controls — admins only (household-wide setting). */
  const actionsFor = (r: Recommendation) =>
    dismissals.canEdit ? (
      <DismissControls
        disabled={dismissals.isPending}
        onSnooze={(note) => dismissals.snooze(r, note)}
        onDismiss={
          r.snoozeOnly ? undefined : (note) => dismissals.dismiss(r, note)
        }
      />
    ) : undefined;
  const dismissedList =
    dismissed.length > 0 ? (
      <Card
        title={`Dismissed or snoozed (${dismissed.length})`}
        subtitle="Hidden from the list above — back if one becomes urgent or a snooze ends."
      >
        {dismissed.map((r) => {
          const d = dismissals.dismissals[r.id];
          const when = d
            ? [
                d.until
                  ? `Snoozed until ${formatDate(d.until, "medium")}`
                  : "Dismissed",
                d.on ? `on ${formatDate(d.on, "medium")}` : null,
              ]
                .filter(Boolean)
                .join(" ")
            : null;
          return (
            <RecommendationRow
              key={r.id}
              recommendation={r}
              fromMilestone={fromOf(r)}
              detail={
                <div className="text-micro text-secondary mt-0.5">
                  {when}
                  {d?.note ? ` — “${d.note}”` : ""}
                </div>
              }
              actions={
                dismissals.canEdit ? (
                  <button
                    type="button"
                    className="text-caption text-muted hover:text-primary"
                    disabled={dismissals.isPending}
                    onClick={() => dismissals.restore(r)}
                  >
                    Restore
                  </button>
                ) : undefined
              }
            />
          );
        })}
      </Card>
    ) : null;
  const header = (
    <PageHeader
      title="Recommendations"
      subtitle="What to do next, most important first — gathered from your milestones and the rest of Ledgr"
    >
      <Link
        href="/milestones"
        className="text-caption text-blue-600 hover:underline"
      >
        Your wins → Milestones
      </Link>
    </PageHeader>
  );
  if (queryPending(advice))
    return (
      <div>
        {header}
        <CardQueryBoundary title="Recommendations" query={advice} />
      </div>
    );
  if (recommendations.length === 0)
    return (
      <div>
        {header}
        <NoRecommendations results={results} dismissed={dismissed.length} />
        {dismissedList}
        <Disclaimer className="mt-3" />
      </div>
    );

  const ranked = recommendations.filter((r) => !r.later);
  const top = ranked.slice(0, TOP_COUNT);
  const rest = ranked.slice(TOP_COUNT);
  const counts = (["now", "soon"] as const)
    .map((urgency) => ({
      urgency,
      n: recommendations.filter((r) => r.urgency === urgency).length,
    }))
    .filter((c) => c.n > 0);
  const row = (r: Recommendation) => (
    <RecommendationRow
      key={r.id}
      recommendation={r}
      fromMilestone={fromOf(r)}
      retirement={retirementOf(r)}
      actions={actionsFor(r)}
    />
  );
  return (
    <div className="space-y-3">
      {header}
      <ViewNote text={VIEW_NOTES.advice} className="" />
      {/* The same opening card as Milestones' "Where You Stand". */}
      <Card title="What to Do">
        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {counts.map((c) => (
            <span key={c.urgency} className="flex items-center gap-1.5">
              <UrgencyIcon urgency={c.urgency} />
              <span className="text-primary font-medium tabular-nums">
                {c.n}
              </span>
              <span className="text-muted">
                {URGENCY_STYLE[c.urgency].label.toLowerCase()}
              </span>
            </span>
          ))}
        </div>
        <RowGroup title="Start here">{top.map(row)}</RowGroup>
        <RowGroup title="After that">
          {recommendations.filter((r) => r.later).map(row)}
        </RowGroup>
      </Card>
      {/* Two columns that end level; cards never move as you use them. */}
      <BalancedColumns
        items={RECOMMENDATION_AREAS.flatMap<ColumnItem>((area) => {
          const rows = rest.filter((r) => r.area === area.key);
          if (rows.length === 0) return [];
          return [
            {
              key: area.key,
              node: (
                <Card title={area.title} subtitle={area.blurb}>
                  <div className="space-y-1">{rows.map(row)}</div>
                </Card>
              ),
              weight: 2 + rows.length * 1.3,
            },
          ];
        }).concat(
          dismissedList
            ? [
                {
                  key: "dismissed",
                  node: dismissedList,
                  weight: 2 + dismissed.length * 1.3,
                },
              ]
            : [],
        )}
      />
      <Disclaimer />
    </div>
  );
}

/** A titled run of rows in the opening card; nothing when it has none. */
function RowGroup({
  title,
  children,
}: {
  title: string;
  children: ReactNode[];
}) {
  if (children.length === 0) return null;
  return (
    <>
      <h3 className="text-caption text-muted mt-3 mb-1.5 font-medium tracking-wide uppercase first:mt-0">
        {title}
      </h3>
      <div className="space-y-1">{children}</div>
    </>
  );
}

/** No item: nothing to do, unless milestones still wait for their data. */
function NoRecommendations({
  results,
  dismissed,
}: {
  results: readonly Pick<MilestoneResult, "status">[];
  dismissed: number;
}) {
  const unjudged = results.filter((m) => m.status === "unknown").length;
  if (unjudged === 0)
    return (
      <EmptyState
        message={
          dismissed > 0 ? "Nothing new to do." : "Nothing to do right now."
        }
        hint={
          dismissed > 0
            ? "What you dismissed or snoozed is listed below."
            : "Every milestone Ledgr can judge is reached or on track."
        }
      />
    );
  return (
    <EmptyState
      message={`${unjudged} milestone${unjudged > 1 ? "s need" : " needs"} data first.`}
      hint={
        <Link href="/milestones" className="text-blue-600 hover:underline">
          Add it on Milestones →
        </Link>
      }
    />
  );
}
