"use client";

/** Client content for the Brokerage page — prefetched by page.tsx. */

import { PageHeader } from "@/components/ui/page-header";
import { NoRetirementData } from "@/components/retirement/no-retirement-data";
import { NotConfiguredNotice } from "@/components/ui/not-configured-notice";
import { SkeletonTable } from "@/components/ui/skeleton";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { BrokerageYearSection } from "./brokerage-sections";
import { BrokerageGoalsPanel } from "./brokerage-sections";
import { BrokerageFundingPanel } from "./brokerage-sections";
import { brokerageFigures } from "./brokerage-figures";
import { useBrokeragePage } from "./use-brokerage-page";
import { useScenario } from "@/lib/context/scenario-context";

export function BrokerageContent() {
  const { viewMode } = useScenario();
  const {
    canEdit,
    portfolioBrokerageAccounts,
    updateCostBasis,
    activeProfileId,
    brokerageLumpSums,
    setBrokerageLumpSums,
    savedAccumQuery,
    projectionQuery,
    data,
    isLoading,
    contributionData,
    brokerageData,
    contributionProfiles,
    saveRamp,
    isGoalsOpen,
    setIsGoalsOpen,
    dollarMode,
    setDollarMode,
  } = useBrokeragePage();

  // Waiting on the saved rows shows the skeleton; their failure shows.
  if (isLoading || queryPending([projectionQuery, savedAccumQuery])) {
    return (
      <QueryBoundary
        query={[projectionQuery, savedAccumQuery]}
        frame={(body) => (
          <div>
            <PageHeader
              title="Brokerage Projection"
              subtitle="Non-retirement investment accounts"
            />
            {body}
          </div>
        )}
        fallback={<SkeletonTable rows={12} className="mt-4" />}
      />
    );
  }
  if (!data?.result) {
    return (
      <div>
        <PageHeader
          title="Brokerage Projection"
          subtitle="Non-retirement investment accounts"
        />
        {data && "notConfigured" in data ? (
          <NotConfiguredNotice reason={data.notConfigured} />
        ) : (
          <NoRetirementData />
        )}
      </div>
    );
  }

  // Run brokerage goals calculator on engine output
  const {
    brokerageResult,
    portfolioAccounts,
    apiBalances,
    budgetLinks,
    deflate,
    totalDirectContribution,
    brokerageRamp,
    activeProfileName,
    hasContextOverrides,
  } = brokerageFigures(
    data,
    contributionData,
    brokerageData,
    dollarMode,
    activeProfileId,
    contributionProfiles,
    viewMode,
  );

  return (
    <div>
      <PageHeader
        title="Brokerage Projection"
        subtitle="Non-retirement investment accounts"
      />

      <BrokerageFundingPanel
        activeProfileName={activeProfileName}
        apiBalances={apiBalances}
        brokerageRamp={brokerageRamp}
        budgetLinks={budgetLinks}
        canEdit={canEdit}
        hasContextOverrides={hasContextOverrides}
        portfolioAccounts={portfolioAccounts}
        portfolioBrokerageAccounts={portfolioBrokerageAccounts}
        totalDirectContribution={totalDirectContribution}
        updateCostBasis={updateCostBasis}
        saveRamp={saveRamp}
        viewMode={viewMode}
      />

      <BrokerageGoalsPanel
        brokerageLumpSums={brokerageLumpSums}
        brokerageResult={brokerageResult}
        canEdit={canEdit}
        data={data}
        isGoalsOpen={isGoalsOpen}
        setBrokerageLumpSums={setBrokerageLumpSums}
        setIsGoalsOpen={setIsGoalsOpen}
      />

      {/* Year-by-Year Projection */}
      <BrokerageYearSection
        brokerageResult={brokerageResult}
        deflate={deflate}
        dollarMode={dollarMode}
        setDollarMode={setDollarMode}
      />
    </div>
  );
}
