"use client";

/** Milestones page body: what has been reached, Money Guy's steps beside the levels they build up
 *  to, then what is on pace and what is still open. */
import { useFirstReached } from "@/app/(dashboard)/milestones/use-first-reached";
import { RaiseHistoryTable } from "@/components/milestones/raise-history-table";
import { AlwaysBuyingDetail } from "@/components/milestones/always-buying-detail";
import { useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { ViewNote } from "@/components/ui/view-note";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import { MILESTONE_STATUS_LABELS } from "@/lib/config/display-labels";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { QueryBoundary } from "@/components/ui/query-boundary";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { TextAction } from "@/components/ui/text-action";
import { EMPTY_PAGE_LINKS } from "@/lib/config/display-labels/empty-pages";
import { Disclaimer } from "@/components/ui/disclaimer";
import { CardQueryBoundary, queryPending } from "@/components/dashboard/utils";
import { useUser, isAdmin } from "@/lib/context/user-context";
import { useMilestones } from "@/lib/hooks/use-milestones";
import {
  MILESTONE_SOURCE_LABELS,
  type MilestoneSource,
} from "@/lib/config/milestones";
import { FoldedMilestones } from "@/components/milestones/folded-milestones";
import type { MilestoneExtras } from "@/components/milestones/milestone-detail";
import { MilestoneRow } from "@/components/milestones/milestone-row";
import { ComingTile } from "@/components/milestones/milestone-tile";
import { OrderOfOperationsCard } from "@/components/milestones/order-of-operations-card";
import { ReachedCard } from "@/components/milestones/reached-card";
import { sortMilestones } from "@/lib/pure/advice/milestones/milestone-summaries";
import type { MilestoneResult } from "@/lib/pure/advice/milestones/milestones.types";
import { wealthLevels } from "@/lib/pure/advice/milestones/wealth-levels";
import { SavingsRateBreakdown } from "@/components/dashboard/savings-rate-breakdown";
import { WealthLevelsCard } from "@/components/milestones/wealth-levels-card";
import { SinceLastYear } from "@/components/milestones/since-last-year";
import {
  AddCustomGoal,
  CheckpointSourcePicker,
  SavingsTargetSourcePicker,
  MilestoneChecklistEditor,
  useCustomGoalActions,
} from "@/components/milestones/milestone-settings";

const SOURCES: MilestoneSource[] = [
  "moneyGuy",
  "personalFinance",
  "bogleheads",
  "fidelity",
  "custom",
];

export function MilestonesContent({ isDemoOnly }: { isDemoOnly: boolean }) {
  const user = useUser();
  const canEdit = isAdmin(user);
  const milestones = useMilestones();
  const { projectionLoading, projectionQueries, input, results } = milestones;
  const firstReachedOf = useFirstReached(results, { isDemoOnly });
  const [source, setSource] = useState<MilestoneSource | null>(null);
  const goalActions = useCustomGoalActions(input?.customGoals ?? []);

  const header = (
    <PageHeader
      title="Milestones"
      subtitle="What you've reached and what's on pace, by The Money Guy Show's and the Bogleheads' rules, plus your own goals"
    >
      <Link
        href="/recommendations"
        className="text-caption text-blue-600 hover:underline"
      >
        What to do → Recommendations
      </Link>
    </PageHeader>
  );
  // No input and no error: a query paused offline, still waiting.
  if (queryPending(milestones) || !input)
    return (
      <div>
        {header}
        <CardQueryBoundary title="Milestones" query={milestones} />
      </div>
    );
  if (results.length === 0)
    return (
      <div>
        {header}
        <EmptyState
          message="No history yet."
          link={EMPTY_PAGE_LINKS.snapshot}
        />
      </div>
    );

  const { won, rules, onPace, open, noData } = sortMilestones(
    results.filter((r) => source === null || r.source === source),
  );
  const projectionFailed = projectionQueries.some((q) => q.error);
  const showsMoneyGuy = source === null || source === "moneyGuy";
  const levels = showsMoneyGuy ? wealthLevels(input, results) : null;
  const facts = levels && { input, results, levels };

  const detailOf = (r: MilestoneResult) => {
    if (
      (r.id === "savingsRate" || r.id === "pfRetirementRate") &&
      input.savings
    )
      return (
        <SavingsRateBreakdown
          savings={input.savings.breakdown}
          excludeMatch={!input.savings.matchCounted}
          includePortfolio
          highIncome={input.savings.highIncome}
          highIncomeThreshold={input.savings.highIncomeThreshold}
        />
      );
    if (r.id === "saveRaises" && input.raises)
      return <RaiseHistoryTable raises={input.raises} />;
    if (r.id === "alwaysBuying" && input.buying)
      return (
        <AlwaysBuyingDetail
          months={input.buying.months}
          downYears={input.buying.downYears}
        />
      );
    return undefined;
  };
  const extrasOf = (r: MilestoneResult): MilestoneExtras => ({
    firstReached: firstReachedOf(r.id),
    detail: detailOf(r),
    extra:
      r.group === "custom" && canEdit ? (
        <TextAction
          tone="danger"
          disabled={goalActions.isPending}
          onClick={() => goalActions.remove(r.id.replace(/^custom:/, ""))}
        >
          Remove goal
        </TextAction>
      ) : undefined,
  });
  const renderRow = (r: MilestoneResult) => (
    <MilestoneRow key={r.id} result={r} extras={extrasOf(r)} />
  );

  return (
    <div className="space-y-3">
      {header}
      <ViewNote text={VIEW_NOTES.milestones} className="" />
      {projectionFailed ? (
        <QueryBoundary
          query={projectionQueries}
          what="the expected dates"
          fallback={null}
        />
      ) : (
        projectionLoading && (
          <p className="text-muted text-xs">Working out expected dates…</p>
        )
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-caption text-muted mr-1">Source</span>
        <SegmentedControl
          ariaLabel="Source"
          value={source ?? "all"}
          onChange={(s) => setSource(s === "all" ? null : s)}
          options={(["all", ...SOURCES] as const).map((s) => ({
            value: s,
            label: s === "all" ? "All" : MILESTONE_SOURCE_LABELS[s],
          }))}
        />
      </div>

      <ReachedCard
        won={won}
        rules={rules}
        firstYear={input.years[0]?.year}
        extrasOf={extrasOf}
      />

      {facts && (
        <div className="grid gap-3 lg:grid-cols-2">
          <OrderOfOperationsCard facts={facts} extrasOf={extrasOf} />
          <WealthLevelsCard facts={facts} />
        </div>
      )}
      <SinceLastYear years={input.years} />

      <Card title="On Pace" titleAs="h2">
        {/* Ties the dates to the plan they come from. */}
        <p className="text-caption text-muted mb-2">
          Soonest first. Years come from your retirement projection:{" "}
          <Link href="/retirement" className="text-blue-600 hover:underline">
            see its assumptions on Retirement
          </Link>
          .
        </p>
        {onPace.length === 0 ? (
          !projectionLoading &&
          !projectionFailed && (
            <p className="text-secondary text-sm">
              Nothing has an expected year yet.
            </p>
          )
        ) : (
          <ul className="grid gap-2 lg:grid-cols-2 2xl:grid-cols-3">
            {onPace.map((r) => (
              <ComingTile key={r.id} result={r} extras={extrasOf(r)} />
            ))}
          </ul>
        )}
        {canEdit && (source === null || source === "custom") && (
          <div className="mt-2">
            <AddCustomGoal
              goals={input.customGoals}
              asOfYear={input.asOfYear}
            />
          </div>
        )}
      </Card>

      {open.length > 0 && (
        <Card title="Still Open" subtitle="Closest first" titleAs="h2">
          <ul className="grid items-start gap-x-6 lg:grid-cols-2 2xl:grid-cols-3">
            {open.map(renderRow)}
          </ul>
        </Card>
      )}

      <FoldedMilestones
        title={MILESTONE_STATUS_LABELS.unknown}
        rows={noData}
        renderRow={renderRow}
      />

      <Card
        title="Checklist and Rules"
        subtitle={`Things Ledgr can't see, and which published rule to follow.${canEdit ? "" : " Set by an admin."}`}
        titleAs="h2"
      >
        <MilestoneChecklistEditor
          checklist={input.checklist}
          canEdit={canEdit}
        />
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5">
          <CheckpointSourcePicker
            source={input.checkpointSource}
            canEdit={canEdit}
          />
          <SavingsTargetSourcePicker
            source={input.savingsTargetSource}
            canEdit={canEdit}
          />
        </div>
      </Card>
      <Disclaimer />
    </div>
  );
}
