"use client";

/** Today's net worth figures: the Net Worth page's cards of them, and the pies the spreadsheet view shares. */

import dynamic from "next/dynamic";
import { SkeletonChart } from "@/components/ui/skeleton";
import { NetWorthComposition } from "@/components/net-worth/net-worth-composition";
import { AssetsLiabilitiesCards } from "@/components/net-worth/assets-liabilities-cards";
import { MetricsRow } from "@/components/net-worth/metrics-row";
import { CardBoundary } from "@/components/dashboard/utils";
import type { RouterOutputs } from "@/lib/trpc";

// Recharts (~250KB each) is code-split; ssr:false as it isn't SSR-friendly.
const NetWorthLocationPie = dynamic(
  () =>
    import("@/components/net-worth/net-worth-location-pie").then((m) => ({
      default: m.NetWorthLocationPie,
    })),
  { loading: () => <SkeletonChart />, ssr: false },
);
const TaxLocationPie = dynamic(
  () =>
    import("@/components/net-worth/tax-location-pie").then((m) => ({
      default: m.TaxLocationPie,
    })),
  { loading: () => <SkeletonChart />, ssr: false },
);

/** Where today's net worth sits, and its tax locations. */
export function NetWorthPies({
  portfolioTotal,
  houseValue,
  cash,
  otherAssets,
  byTaxType,
  yearLabel,
  className,
}: {
  portfolioTotal: number;
  houseValue: number;
  cash: number;
  otherAssets: number;
  byTaxType: Map<string, number>;
  yearLabel?: number;
  className: string;
}) {
  return (
    <div className={className}>
      <NetWorthLocationPie
        portfolioTotal={portfolioTotal}
        houseValue={houseValue}
        cash={cash}
        otherAssets={otherAssets}
        yearLabel={yearLabel}
      />
      <TaxLocationPie
        byTaxType={byTaxType}
        portfolioTotal={portfolioTotal}
        yearLabel={yearLabel}
      />
    </div>
  );
}

type Summary = RouterOutputs["netWorth"]["computeSummary"];

export function NetWorthTodayCards({
  data,
  result,
  displayHomeValue,
  displayNetWorth,
  byTaxType,
  useMarketValue,
  handleSettingUpdate,
}: {
  data: Summary;
  result: NonNullable<Summary["result"]>;
  displayHomeValue: number;
  displayNetWorth: number;
  byTaxType: Map<string, number>;
  useMarketValue: boolean;
  handleSettingUpdate: (key: string, value: string) => void;
}) {
  const {
    portfolioTotal,
    portfolioAccounts,
    mortgageBalance,
    cash,
    cashSource,
    cashMissingAccounts,
    otherAssets,
    otherAssetItems,
    otherAssetsSyncSource,
    otherLiabilitiesParts,
    hasHouse,
  } = data;
  return (
    <>
      {/* Pie Charts: Net Worth Location + Tax Location */}
      <CardBoundary title="Net Worth Allocation">
        <NetWorthPies
          portfolioTotal={portfolioTotal}
          houseValue={displayHomeValue}
          cash={cash}
          otherAssets={otherAssets}
          byTaxType={byTaxType}
          className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2"
        />
      </CardBoundary>

      {/* Net Worth Composition */}
      <CardBoundary title="Net Worth Composition">
        <NetWorthComposition
          portfolioTotal={portfolioTotal}
          displayHomeValue={displayHomeValue}
          cash={cash}
          otherAssets={otherAssets}
          totalLiabilities={result.totalLiabilities}
          displayNetWorth={displayNetWorth}
          hasHouse={hasHouse}
        />
      </CardBoundary>

      {/* Asset & Liability breakdown */}
      <CardBoundary title="Assets & Liabilities">
        <AssetsLiabilitiesCards
          portfolioTotal={portfolioTotal}
          portfolioAccounts={portfolioAccounts}
          byTaxType={byTaxType}
          cash={cash}
          cashSource={cashSource}
          cashMissingAccounts={cashMissingAccounts}
          displayHomeValue={displayHomeValue}
          otherAssets={otherAssets}
          otherAssetItems={otherAssetItems}
          otherAssetsSyncSource={otherAssetsSyncSource}
          mortgageBalance={mortgageBalance}
          otherLiabilities={otherLiabilitiesParts}
          totalLiabilities={result.totalLiabilities}
          useMarketValue={useMarketValue}
          hasHouse={hasHouse}
          onSettingUpdate={handleSettingUpdate}
        />
      </CardBoundary>

      {/* Metrics row */}
      <CardBoundary title="Key Metrics">
        <MetricsRow
          wealthScore={
            useMarketValue
              ? result.wealthScoreMarket
              : result.wealthScoreCostBasis
          }
          aawScore={
            useMarketValue ? result.aawScoreMarket : result.aawScoreCostBasis
          }
          fiProgress={result.fiProgress}
          fiTarget={data.fiTarget}
          netWorthMarket={result.netWorthMarket}
          netWorthCostBasis={result.netWorthCostBasis}
        />
      </CardBoundary>
    </>
  );
}
