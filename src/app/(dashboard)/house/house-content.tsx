"use client";

/** Displays home value, improvement history, and equity estimates with links to the liabilities page for mortgage context. */
import { WarningBox } from "@/components/ui/warning-lines";
import { loanFeedIsStale } from "@/lib/pure/sync/simplefin-feeds";
import {
  HomeImprovementsCard,
  useHomeImprovementEdits,
} from "./home-improvements-card";
import { HouseQueryBoundary } from "./house-query-boundary";
import { PropertyTaxesCard, usePropertyTaxEdits } from "./property-taxes-card";
import { queryPending } from "@/components/ui/query-boundary";
import Link from "next/link";
import { trpc } from "@/lib/trpc";
import { Card, Metric } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { HelpTip } from "@/components/ui/help-tip";
import { formatCurrency, formatPercent, formatDate } from "@/lib/utils/format";
import { budgetApiServiceLabel } from "@/lib/config/display-labels";
import { safeDivide } from "@/lib/utils/math";
import { SyncBadge } from "@/components/net-worth/sync-badge";
import { LoanTermCells } from "@/components/debts/loan-term-cells";
import { useYearEndTargetingInput } from "@/lib/hooks/use-year-end-targeting";
import { useToday } from "@/lib/hooks/use-today";

export function HouseContent() {
  const targeting = useYearEndTargetingInput();
  const assets = trpc.assets.computeSummary.useQuery(targeting);
  const { data: assetData } = assets;
  const mortgage = trpc.mortgage.computeActiveSummary.useQuery();
  const { data: mortgageData } = mortgage;
  const { data: activeBudgetApi } = trpc.sync.getActiveBudgetApi.useQuery();
  const { data: linkableLoans } = trpc.simplefin.listLinkableLoans.useQuery();
  const taxes = trpc.assets.listPropertyTaxes.useQuery();
  const utils = trpc.useUtils();

  const thisYear = String(useToday().getFullYear());

  const invalidateAll = () => {
    utils.assets.invalidate();
    utils.mortgage.invalidate();
    utils.historical.invalidate();
    utils.netWorth.invalidate();
  };

  const homeImprovementEdits = useHomeImprovementEdits(thisYear, invalidateAll);
  const propertyTaxEdits = usePropertyTaxEdits(thisYear, invalidateAll);

  const queries = [assets, mortgage, taxes];
  if (queryPending(queries)) return <HouseQueryBoundary query={queries} />;

  const current = assetData?.current;
  const activeLoan = mortgageData?.loans.find(
    (l) => l.id === mortgageData.activeLoanId,
  );
  const loanResult = mortgageData?.activeLoanResult ?? undefined;
  const fedBySimplefin =
    linkableLoans?.find((l) => l.id === loanResult?.loanId)?.fedBySimplefin ??
    false;
  const balanceSource = fedBySimplefin ? "simplefin" : (activeBudgetApi ?? "");
  const feedAsOf = fedBySimplefin ? loanResult?.apiBalanceDate : undefined;
  const homeImprovements = assetData?.homeImprovements ?? [];
  const hiTotal = homeImprovements.reduce((s, hi) => s + hi.cost, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="House"
        subtitle="Home value, mortgage summary, property taxes, and improvements"
      />
      <WarningBox warnings={assetData?.warnings} />
      {current?.hasHouse && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Card
            title={
              <>
                Home Value{" "}
                {current.houseValueSynced && (
                  <SyncBadge source={activeBudgetApi ?? ""} />
                )}
              </>
            }
          >
            <Metric
              value={formatCurrency(current.houseValue)}
              label={
                activeLoan
                  ? `Purchase: ${formatCurrency(Number(activeLoan.propertyValuePurchase))}`
                  : undefined
              }
            />
          </Card>

          <Card title="Mortgage Balance">
            <Metric value={formatCurrency(current.mortgageBalance)} />
            {loanResult?.apiBalance != null && (
              <SyncBadge source={balanceSource} />
            )}
            {feedAsOf && (
              <p
                className={`text-caption mt-1 ${
                  loanFeedIsStale(feedAsOf, new Date())
                    ? "text-amber-600"
                    : "text-muted"
                }`}
              >
                As of {formatDate(feedAsOf)}
              </p>
            )}
          </Card>

          <Card title="Equity">
            <Metric
              value={formatCurrency(current.houseEquity)}
              label={
                loanResult
                  ? `${formatPercent(1 - safeDivide(current.mortgageBalance, current.houseValue, 0)!, 1)} equity`
                  : undefined
              }
            />
          </Card>

          <Card title="Home Improvements">
            <Metric
              value={formatCurrency(hiTotal)}
              label={`${homeImprovements.length} items`}
            />
          </Card>
        </div>
      )}
      {!current?.hasHouse && !taxes.data?.length && (
        <Card>
          <div className="py-12 text-center">
            <h2 className="text-muted">No house data yet</h2>
            <p className="text-faint mt-2 text-sm">
              Add a mortgage on the{" "}
              <Link
                href="/liabilities"
                className="text-blue-600 hover:underline"
              >
                Liabilities
              </Link>{" "}
              page, or record property taxes or home improvements below to get
              started.
            </p>
          </div>
        </Card>
      )}

      {loanResult && activeLoan && (
        <Card
          title={
            <span className="flex items-center gap-2">
              Mortgage Summary
              <HelpTip text="Basic mortgage info. Full amortization detail on the Liabilities page." />
            </span>
          }
          headerRight={
            <Link
              href="/liabilities"
              className="text-xs text-blue-600 hover:text-blue-800 hover:underline"
            >
              Full detail →
            </Link>
          }
        >
          <div className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-4">
            <div>
              <div className="text-muted">Loan</div>
              <div className="font-medium">{activeLoan.name}</div>
            </div>
            <div>
              <div className="text-muted">Rate</div>
              <div className="font-medium">
                {formatPercent(Number(activeLoan.interestRate), 3)}
              </div>
            </div>
            <div>
              <div className="text-muted">Monthly P&I</div>
              <div className="font-medium">
                {formatCurrency(Number(activeLoan.principalAndInterest))}
              </div>
            </div>
            <LoanTermCells
              loan={loanResult}
              labelClass="text-muted"
              valueClass="font-medium"
            />
            <div>
              <div className="text-muted">Ahead of Schedule</div>
              <div className="font-medium text-green-600">
                {loanResult.monthsAheadOfSchedule > 0
                  ? `${loanResult.monthsAheadOfSchedule} months`
                  : "—"}
              </div>
            </div>
            <div>
              <div className="text-muted">Interest Saved</div>
              <div className="font-medium text-green-600">
                {loanResult.totalInterestSaved > 0
                  ? formatCurrency(loanResult.totalInterestSaved)
                  : "—"}
              </div>
            </div>
            <div>
              <div className="text-muted">Paid Off</div>
              <div className="font-medium">
                {formatPercent(loanResult.payoffPercent, 1)}
              </div>
            </div>
          </div>
          {loanResult.apiBalance != null &&
            loanResult.calculatedBalance != null && (
              <div className="mt-3 rounded bg-blue-50 p-2 text-xs text-blue-700">
                {budgetApiServiceLabel(balanceSource)} balance:{" "}
                {formatCurrency(loanResult.apiBalance)} | Calculated:{" "}
                {formatCurrency(loanResult.calculatedBalance)} | Diff:{" "}
                {formatCurrency(
                  Math.abs(
                    loanResult.apiBalance - loanResult.calculatedBalance,
                  ),
                )}
              </div>
            )}
        </Card>
      )}

      <PropertyTaxesCard records={taxes.data} edits={propertyTaxEdits} />

      {/* Utilities — lives in the Upkeep domain; linked here for convenience */}
      <Link href="/upkeep/utilities" className="block">
        <Card className="hover:bg-surface-sunken transition-colors">
          <div className="flex items-center justify-between">
            <div>
              <p className="font-medium">Utilities</p>
              <p className="text-faint text-sm">
                Gas, water &amp; electric cost and usage history
              </p>
            </div>
            <span className="text-sm text-blue-600 hover:underline">
              View tracker →
            </span>
          </div>
        </Card>
      </Link>

      <HomeImprovementsCard
        homeImprovements={homeImprovements}
        hiTotal={hiTotal}
        edits={homeImprovementEdits}
      />
    </div>
  );
}
