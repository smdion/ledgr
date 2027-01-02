"use client";

/** Milestones page body: the levels of wealth and the FOO steps, the milestones still open, then
 *  the reached ones and the ones with no data, each folded to a line. */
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
import {
  MilestoneRow,
  STATUS_STYLE,
} from "@/components/milestones/milestone-row";
import { FoldedMilestones } from "@/components/milestones/folded-milestones";
import {
  milestoneTimeline,
  sortMilestones,
} from "@/lib/pure/advice/milestones/milestone-summaries";
import type { MilestoneResult } from "@/lib/pure/advice/milestones/milestones.types";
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

export function MilestonesContent() {
  const user = useUser();
  const canEdit = isAdmin(user);
  const milestones = useMilestones();
  const { projectionLoading, projectionQueries, input, results } = milestones;
  const firstReachedOf = useFirstReached(results);
  const [source, setSource] = useState<MilestoneSource | null>(null);
  const goalActions = useCustomGoalActions(input?.customGoals ?? []);

  const header = (
    <PageHeader
      title="Milestones"
      subtitle="What you've reached, where you stand, and what's next — The Money Guy Show's and the Bogleheads' rules, plus your own goals"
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

  const shown = results.filter((r) => source === null || r.source === source);
  const { open, reached, noData } = sortMilestones(shown);
  const timeline = milestoneTimeline(shown);
  const latest = timeline.at(-1);
  const justReached = reached
    .filter((r) => firstReachedOf(r.id)?.isNew)
    .map((r) => r.title);
  const canAddGoal = canEdit && (source === null || source === "custom");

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
  const renderRow = (r: MilestoneResult) => (
    <MilestoneRow
      key={r.id}
      result={r}
      firstReached={firstReachedOf(r.id)}
      detail={detailOf(r)}
      extra={
        r.group === "custom" && canEdit ? (
          <TextAction
            tone="danger"
            disabled={goalActions.isPending}
            onClick={() => goalActions.remove(r.id.replace(/^custom:/, ""))}
          >
            Remove goal
          </TextAction>
        ) : undefined
      }
    />
  );

  return (
    <div className="space-y-3">
      {header}
      <ViewNote text={VIEW_NOTES.milestones} className="" />
      {projectionQueries.some((q) => q.error) ? (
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

      {(source === null || source === "moneyGuy") && (
        <WealthLevelsCard results={results} input={input} />
      )}
      <SinceLastYear years={input.years} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        <span className="flex flex-wrap items-center gap-1.5">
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
        </span>
        <CheckpointSourcePicker
          source={input.checkpointSource}
          canEdit={canEdit}
        />
        <SavingsTargetSourcePicker
          source={input.savingsTargetSource}
          canEdit={canEdit}
        />
      </div>

      <Card title={`Working on (${open.length})`}>
        {/* Ties the dates to the plan they come from. */}
        <p className="text-caption text-muted mb-2">
          Closest first. &ldquo;On pace for&rdquo; dates come from your
          retirement projection —{" "}
          <Link href="/retirement" className="text-blue-600 hover:underline">
            see its assumptions on Retirement
          </Link>
          .
        </p>
        {open.length === 0 ? (
          <p className="text-muted text-sm">Nothing is open.</p>
        ) : (
          <div className="grid items-start gap-x-6 lg:grid-cols-2">
            {open.map(renderRow)}
          </div>
        )}
        {canAddGoal && (
          <div className="mt-2">
            <AddCustomGoal
              goals={input.customGoals}
              asOfYear={input.asOfYear}
            />
          </div>
        )}
      </Card>

      <FoldedMilestones
        title={MILESTONE_STATUS_LABELS.reached}
        summary={
          justReached.length > 0
            ? `New: ${justReached.join(", ")}`
            : latest
              ? `Latest: ${latest.label}, ${latest.year}`
              : null
        }
        rows={reached}
        renderRow={renderRow}
      >
        {timeline.length > 0 && (
          <ol
            aria-label="Reached so far"
            className="mb-4 flex flex-wrap gap-1.5"
          >
            {timeline.map((t) => (
              <li
                key={`${t.id}-${t.label}`}
                className={`text-caption rounded-full px-2 py-0.5 ${STATUS_STYLE.reached.chip}`}
              >
                <span className="font-semibold">{t.year}</span> · {t.label}
              </li>
            ))}
          </ol>
        )}
      </FoldedMilestones>
      <FoldedMilestones
        title={MILESTONE_STATUS_LABELS.unknown}
        summary={noData.map((r) => r.title).join(", ")}
        rows={noData}
        renderRow={renderRow}
      />

      <Card
        title="Checklist"
        subtitle={
          canEdit
            ? "Things Ledgr can't see — tick them off as they're done."
            : "Ticked by an admin."
        }
      >
        <MilestoneChecklistEditor
          checklist={input.checklist}
          canEdit={canEdit}
        />
      </Card>
      <Disclaimer />
    </div>
  );
}
