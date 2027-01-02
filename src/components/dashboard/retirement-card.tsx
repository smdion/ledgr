"use client";

import { useHighIncomeHousehold } from "@/lib/hooks/use-high-income-household";
import { memo } from "react";
import { NotConfiguredNotice } from "@/components/ui/not-configured-notice";

import { trpc } from "@/lib/trpc";
import { useDashboardProjection } from "@/lib/hooks/use-dashboard-projection";
import { useYearEndTargetingInput } from "@/lib/hooks/use-year-end-targeting";
import { useContributionSummaryInput } from "@/lib/hooks/use-contribution-summary-input";
import { atFullYearPay } from "@/lib/pure/advice/milestones/input";
import { Card } from "@/components/ui/card";
import { CardQueryBoundary, queryPending } from "./utils";
import { RetirementBenchmarks } from "./retirement-benchmarks";
import {
  renderWithdrawalRow,
  renderCoastFireRow,
  renderLastRunRow,
} from "./retirement-card-rows";
import {
  ContributionsRow,
  DurationRow,
  NestEggFigure,
  RetirementAccountsBreakdown,
  SimulatedSuccessRow,
  TaxRoomRow,
} from "./retirement-card-stats";
import { ViewNote } from "@/components/ui/view-note";
import { VIEW_NOTES } from "@/lib/config/display-labels/view-notes";
import { PlanTimeRows, RetirementBudgetRow } from "./retirement-card-plan-rows";
import { retirementCardFigures } from "./retirement-card-figures";
import { useSavingsRateOptions } from "@/lib/hooks/use-savings-rate-options";
import { EngineWarnings } from "@/components/retirement-projection/engine-warnings";

function RetirementCardImpl() {
  const projection = useDashboardProjection();
  const { engineInput, ready, data, gate } = projection;
  // The household's checkpoint table and today's figures for Readiness —
  // the same queries (and inputs) the Milestones engine reads.
  const { data: milestones } = trpc.milestones.computeInputs.useQuery(
    useYearEndTargetingInput(),
  );
  const { data: fullYear } = trpc.contribution.computeSummary.useQuery({
    ...useContributionSummaryInput(),
    isFullYear: true,
  });
  const thisYear =
    milestones && fullYear && atFullYearPay(milestones, fullYear).at(-1);
  // The match switch shared with every savings rate and contribution total.
  const household = useHighIncomeHousehold();
  const { excludeMatch } = useSavingsRateOptions(household.highIncome === true);
  const { data: coastFire } = trpc.projection.readings.getCoastFire.useQuery(
    engineInput,
    { staleTime: 0, enabled: ready },
  );
  // Peek-only reads of the Simulation's cache, never a run; always re-read, so a run made on the
  // Retirement page shows here. The plan verdict words Duration and Simulated success.
  const peekOptions = { staleTime: 0, enabled: ready };
  const nestEgg = trpc.projection.readings.getNestEgg.useQuery(
    engineInput,
    peekOptions,
  );
  const { data: planVerdict } =
    trpc.projection.readings.getPlanVerdict.useQuery(engineInput, peekOptions);
  const queries = [projection, gate, nestEgg, ...household.queries];
  if (queryPending(queries) || household.highIncome === undefined)
    return <CardQueryBoundary title="Retirement" query={queries} />;
  if (data && "notConfigured" in data)
    return (
      <Card title="Retirement" href="/retirement">
        <NotConfiguredNotice reason={data.notConfigured} />
      </Card>
    );
  if (!data?.result)
    return (
      <Card title="Retirement" href="/retirement">
        <p className="text-faint text-sm">
          Add a person and configure retirement settings to see projections.
        </p>
      </Card>
    );

  const {
    settings,
    retirementResult,
    retirementPortfolio,
    endAge,
    currentAge,
    yearOf,
    firstYear,
    retirementYear,
    retired,
    portfolioTotal,
    annualContributions,
    employerContributions,
    yearsToRetirement,
    sustainableWithdrawal,
    nestEggAge,
    nestEggDisplay,
    totalWithMatch,
    retirementBudget,
  } = retirementCardFigures(data, nestEgg.data);

  return (
    <Card title="Retirement" href="/retirement">
      <div className="grid gap-x-8 gap-y-4 md:grid-cols-2">
        <div>
          <NestEggFigure
            nestEggDisplay={nestEggDisplay}
            yearOf={yearOf}
            nestEggAge={nestEggAge}
          />
          <div className="mt-3 space-y-1 text-sm">
            <PlanTimeRows
              yearsToRet={yearsToRetirement}
              firstYear={firstYear}
              retirementYear={retirementYear}
              retired={retired}
              portfolioTotal={portfolioTotal}
            />
            <RetirementAccountsBreakdown
              retPortfolio={retirementPortfolio}
              portfolioTotal={portfolioTotal}
            />
            <ContributionsRow
              excludeMatch={excludeMatch}
              annualContributions={annualContributions}
              totalWithMatch={totalWithMatch}
              employerContributions={employerContributions}
            />
            <ViewNote
              text={VIEW_NOTES.fullYearRate}
              className="ml-3 text-right"
            />
            <TaxRoomRow summary={household.summary} />
            <div className="border-subtle my-1 border-t" />
            <RetirementBudgetRow retirementBudget={retirementBudget} />
            {!!sustainableWithdrawal &&
              renderWithdrawalRow(settings, sustainableWithdrawal)}
            {coastFire &&
              coastFire.leads !== "none" &&
              renderCoastFireRow(coastFire)}
            <SimulatedSuccessRow reading={planVerdict} />
            {renderLastRunRow(nestEgg.data, coastFire)}
            <DurationRow endAge={endAge} reading={planVerdict} />
            <EngineWarnings warnings={coastFire?.notes ?? []} />
          </div>
        </div>
        <div className="md:border-subtle md:border-l md:pl-8">
          <RetirementBenchmarks
            data={{ ...data, result: retirementResult }}
            currentAge={currentAge}
            checkpoint={
              milestones && thisYear
                ? {
                    source: milestones.checkpointSource,
                    now: thisYear,
                    allAccountsByYear: data.result.projectionByYear,
                  }
                : null
            }
          />
        </div>
      </div>
    </Card>
  );
}

export const RetirementCard = memo(RetirementCardImpl);
