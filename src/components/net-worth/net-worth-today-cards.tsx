"use client";

/** Today's net worth figures: the Net Worth page's cards of them, and the pies the spreadsheet view shares. */

import dynamic from "next/dynamic";
import { Card } from "@/components/ui/card";
import { SkeletonChart } from "@/components/ui/skeleton";
import { NetWorthComposition } from "@/components/net-worth/net-worth-composition";
import { AssetsLiabilitiesCards } from "@/components/net-worth/assets-liabilities-cards";
import { MetricsRow } from "@/components/net-worth/metrics-row";
import { CardBoundary } from "@/components/dashboard/utils";
import { NoSnapshotNote } from "@/components/net-worth/no-snapshot-note";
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

/** Where today's net worth sits, and its tax locations; the note with no snapshot (houseValue null). */
export function NetWorthPies({
  portfolioTotal,
  houseValue,
  cash,
  otherAssets,
  mortgageBalance,
  otherLiabilities,
  byTaxType,
  className,
}: {
  portfolioTotal: number;
  houseValue: number | null;
  cash: number;
  otherAssets: number;
  mortgageBalance: number;
  otherLiabilities: number;
  byTaxType: Map<string, number>;
  className: string;
}) {
  if (houseValue === null) return <NoSnapshotNote />;
  return (
    <div className={className}>
      <NetWorthLocationPie
        portfolioTotal={portfolioTotal}
        houseValue={houseValue}
        cash={cash}
        otherAssets={otherAssets}
        mortgageBalance={mortgageBalance}
        otherLiabilities={otherLiabilities}
      />
      <TaxLocationPie byTaxType={byTaxType} portfolioTotal={portfolioTotal} />
    </div>
  );
}

type Summary = RouterOutputs["netWorth"]["computeSummary"];

const TODAY_CARD_TITLES = [
  "Net Worth Allocation",
  "Net Worth Composition",
  "Assets & Liabilities",
  "Key Metrics",
] as const;

/** Each card reads today's portfolio snapshot: with none, each shows the note. */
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
  result: Summary["result"];
  displayHomeValue: number | null;
  displayNetWorth: number | null;
  byTaxType: Map<string, number>;
  useMarketValue: boolean;
  /** Absent for a viewer who can't save: the typed figures read only. */
  handleSettingUpdate?: (key: string, value: string) => void;
}) {
  if (!result || displayHomeValue === null || displayNetWorth === null)
    return (
      <div className="mb-8 grid grid-cols-1 gap-4 md:grid-cols-2">
        {TODAY_CARD_TITLES.map((title) => (
          <Card key={title} title={title}>
            <NoSnapshotNote />
          </Card>
        ))}
      </div>
    );
  const {
    portfolioTotal,
    portfolioAccounts,
    mortgageBalance,
    cash,
    cashEntered,
    cashSource,
    cashMissingAccounts,
    otherAssets,
    otherAssetItems,
    otherAssetsSyncSource,
    otherLiabilities,
    otherLiabilitiesParts,
    hasHouse,
    homeEntered,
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
          mortgageBalance={mortgageBalance}
          otherLiabilities={otherLiabilities}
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
          cashEntered={cashEntered}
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
          homeEntered={homeEntered}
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
          scoreIncomeNeeded={result.scoreIncomeNeeded}
          vsIncomeEarned={{
            ...result.vsIncomeEarned,
            share: useMarketValue
              ? result.vsIncomeEarned.market
              : result.vsIncomeEarned.costBasis,
          }}
          fiProgress={result.fiProgress}
          fiTarget={data.fiTarget}
          netWorthMarket={result.netWorthMarket}
          netWorthCostBasis={result.netWorthCostBasis}
        />
      </CardBoundary>
    </>
  );
}
