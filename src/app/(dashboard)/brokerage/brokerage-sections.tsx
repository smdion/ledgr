import type { DollarBasis } from "@/lib/config/enum-values";
import React from "react";
import { Card } from "@/components/ui/card";
import { HelpTip } from "@/components/ui/help-tip";
import { DollarsPills } from "@/components/retirement-projection/projection-card/dollars-pills";
import { WarningBox } from "@/components/ui/warning-lines";
import { YearByYearTable } from "./brokerage-year-table";
import { BrokerageGoalsSection } from "@/app/(dashboard)/brokerage/brokerage-goals";
import { GoalStatusTable } from "./brokerage-goal-status";
import {
  PlannedEventsCard,
  type PlannedEventsCardProps,
} from "./brokerage-planned-events";
import type { trpc, RouterOutputs } from "@/lib/trpc";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import type { calculateBrokerageGoals } from "@/lib/pure/savings/brokerage-goals";
import {
  CostBasisEditor,
  FundingSources,
  ByAccountSummary,
  type DirectContribution,
} from "./brokerage-funding";

export type BrokerageYearSectionProps = {
  brokerageResult: ReturnType<typeof calculateBrokerageGoals>;
  deflate: React.ComponentProps<typeof YearByYearTable>["deflate"];
  dollarMode: DollarBasis;
  setDollarMode: React.Dispatch<React.SetStateAction<DollarBasis>>;
};

/** The year-by-year projection card, with its dollar toggle, and the warnings. */
export function BrokerageYearSection({
  brokerageResult,
  deflate,
  dollarMode,
  setDollarMode,
}: BrokerageYearSectionProps) {
  return (
    <>
      <Card title="Year-by-Year Projection" className="mt-6">
        <div className="mb-3 flex items-center justify-end">
          <DollarsPills dollarMode={dollarMode} setDollarMode={setDollarMode} />
        </div>
        <YearByYearTable
          years={brokerageResult.projectionByYear}
          deflate={deflate}
        />
      </Card>

      {/* Warnings */}
      <WarningBox warnings={brokerageResult.warnings} className="mt-4" />
    </>
  );
}

export type BrokerageGoalsPanelProps = PlannedEventsCardProps & {
  brokerageResult: ReturnType<typeof calculateBrokerageGoals>;
  canEdit: boolean;
  isGoalsOpen: boolean;
  setIsGoalsOpen: React.Dispatch<React.SetStateAction<boolean>>;
};

/** Goal funding status, the goals editor and the planned events. */
export function BrokerageGoalsPanel({
  brokerageLumpSums,
  brokerageResult,
  canEdit,
  data,
  isGoalsOpen,
  setBrokerageLumpSums,
  setIsGoalsOpen,
}: BrokerageGoalsPanelProps) {
  return (
    <>
      {/* Goal Funding Status */}
      {brokerageResult.goals.length > 0 && (
        <Card title="Goal Funding Status" className="mt-6">
          <p className="text-muted mb-2 text-xs">
            Set a target amount and year — the engine withdraws from brokerage
            when the target year arrives and shows whether you are on track.
            <HelpTip text="Goals are automatic: the projection engine deducts the target amount from your brokerage balance in the target year. If the balance is insufficient, the shortfall is shown." />
          </p>
          <GoalStatusTable goals={brokerageResult.goals} />
        </Card>
      )}

      {/* Manage Goals (collapsible) */}
      {canEdit && (
        <div className="mt-6 rounded-lg border p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h4 className="text-label text-muted font-semibold tracking-wider uppercase">
                Manage Goals
              </h4>
              <HelpTip text="Create, edit, or delete brokerage goals. Each goal defines a target amount and year — the engine automatically withdraws from your brokerage in that year." />
            </div>
            <button
              type="button"
              onClick={() => setIsGoalsOpen(!isGoalsOpen)}
              className={`rounded px-3 py-1 text-xs font-medium transition-colors ${
                isGoalsOpen
                  ? "bg-surface-strong text-muted hover:text-primary"
                  : "bg-indigo-600 text-white hover:bg-indigo-700"
              }`}
            >
              {isGoalsOpen ? "Done" : "Edit Goals"}
            </button>
          </div>
          {isGoalsOpen && (
            <div className="mt-3">
              <BrokerageGoalsSection />
            </div>
          )}
        </div>
      )}

      {/* Planned Events */}
      {canEdit && (
        <PlannedEventsCard
          brokerageLumpSums={brokerageLumpSums}
          data={data}
          setBrokerageLumpSums={setBrokerageLumpSums}
        />
      )}
    </>
  );
}

export type BrokerageFundingPanelProps = {
  activeProfileName: string | null;
  apiBalances: RouterOutputs["brokerage"]["computeSummary"]["apiBalances"];
  brokerageRamp: number;
  budgetLinks: RouterOutputs["brokerage"]["computeSummary"]["budgetLinks"];
  canEdit: boolean;
  hasContextOverrides: boolean;
  portfolioAccounts: RouterOutputs["contribution"]["computeSummary"]["jointAccountTypes"];
  portfolioBrokerageAccounts: RouterOutputs["performance"]["performanceAccounts"]["list"];
  totalDirectContribution: DirectContribution;
  updateCostBasis: ReturnType<
    typeof trpc.performance.updateCostBasis.useMutation
  >;
  saveRamp: ReturnType<
    typeof trpc.brokerage.setContributionIncrease.useMutation
  >;
  viewMode: ViewMode;
};

/** The projection basis note, cost basis, funding sources and by-account summary. */
export function BrokerageFundingPanel({
  activeProfileName,
  apiBalances,
  brokerageRamp,
  budgetLinks,
  canEdit,
  hasContextOverrides,
  portfolioAccounts,
  portfolioBrokerageAccounts,
  totalDirectContribution,
  updateCostBasis,
  saveRamp,
  viewMode,
}: BrokerageFundingPanelProps) {
  return (
    <>
      {hasContextOverrides && (
        <div className="border-subtle bg-surface-secondary text-muted mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border px-4 py-2 text-xs">
          <span className="text-secondary font-medium">Projection basis:</span>
          <span>
            Contribution profile:{" "}
            <span className="text-primary font-medium">
              {activeProfileName}
            </span>
          </span>
          <HelpTip text="These settings are applied to both the funding summary and the year-by-year projection. Change them on the Paycheck page." />
        </div>
      )}

      {portfolioBrokerageAccounts.length > 0 && (
        <Card title="Cost Basis" className="mt-4">
          <CostBasisEditor
            accounts={portfolioBrokerageAccounts}
            canEdit={canEdit}
            onSave={(performanceAccountId, costBasis) =>
              updateCostBasis.mutate({ performanceAccountId, costBasis })
            }
          />
        </Card>
      )}

      <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Funding Sources */}
        <Card title="Funding Sources" className="lg:col-span-1">
          <FundingSources
            directContribution={totalDirectContribution}
            viewMode={viewMode}
            ramp={brokerageRamp}
            canEdit={canEdit}
            onRampChange={(amount) => saveRamp.mutate({ amount })}
          />
        </Card>

        {/* By Account */}
        <Card title="By Account" className="lg:col-span-2">
          <ByAccountSummary
            accounts={portfolioAccounts}
            viewMode={viewMode}
            apiBalances={apiBalances}
            budgetLinks={budgetLinks}
          />
        </Card>
      </div>
    </>
  );
}
