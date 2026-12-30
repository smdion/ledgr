"use client";

import { FocusLink } from "@/components/ui/focus-link";
import React, { useState, memo } from "react";
import { trpc } from "@/lib/trpc";
import { Card, Metric } from "@/components/ui/card";
import { HelpTip } from "@/components/ui/help-tip";
import { DASHBOARD_TIPS } from "@/lib/config/display-labels/dashboard";
import { WarningBox } from "@/components/ui/warning-lines";
import { currencyOrDash, formatCurrency, formatDate } from "@/lib/utils/format";
import { enteredCash } from "@/lib/pure/net-worth/net-worth";
import { budgetApiServiceLabel } from "@/lib/config/display-labels";
import { useYearEndTargetingInput } from "@/lib/hooks/use-year-end-targeting";
import { CardQueryBoundary, queryPending } from "./utils";
import { MortgagePayoff } from "./mortgage-payoff";
import { PlanPaceLine } from "./plan-pace-line";
import { todayFigures } from "@/components/net-worth/today-figures";
import { NoSnapshotNote } from "@/components/net-worth/no-snapshot-note";
import { calendarDateOf } from "@/lib/utils/calendar-date";
import { useToday } from "@/lib/hooks/use-today";
import { hasPermission, useUser } from "@/lib/context/user-context";

function NetWorthCardImpl() {
  const today = useToday();
  const user = useUser();
  const targeting = useYearEndTargetingInput();
  const summary = trpc.netWorth.computeSummary.useQuery(targeting);
  const { data } = summary;
  const { data: syncStatus } = trpc.sync.getSyncStatus.useQuery();
  // The snapshot plus what's changed since — the Current Balances card's
  // figures. Asked only with the portfolio permission its procedure checks.
  const { data: sinceSnapshot } =
    trpc.investments.getLiveSinceSnapshot.useQuery(undefined, {
      enabled: hasPermission(user, "portfolio"),
      retry: false,
    });
  const [useMarket, setUseMarket] = useState(true);
  if (queryPending(summary))
    return <CardQueryBoundary title="Net Worth" query={summary} />;
  if (!data?.result)
    return (
      <Card title="Net Worth" href="/networth">
        <NoSnapshotNote />
      </Card>
    );

  const { displayNetWorth: displayNW, displayHomeValue: homeValue } =
    todayFigures(data.result, useMarket, data.homeValueEstimated);

  // Freshness footer: the snapshot half shows when a snapshot exists; the
  // budget-API half only when a budget API drives cash (cashSource !== "manual").
  const freshnessParts: string[] = [];
  if (data.snapshotDate) {
    freshnessParts.push(`Snapshot ${formatDate(data.snapshotDate, "medium")}`);
  }
  if (data.cashSource !== "manual" && syncStatus?.lastSynced) {
    const serviceLabel = budgetApiServiceLabel(syncStatus.service);
    const time = formatDate(new Date(syncStatus.lastSynced), "time");
    freshnessParts.push(`${serviceLabel} synced ${time}`);
  }

  return (
    <Card
      title={
        <>
          Net Worth
          <HelpTip text={DASHBOARD_TIPS.netWorth} />
        </>
      }
      href="/networth"
    >
      <div className="mb-1 flex items-center justify-between">
        <div>
          <Metric value={formatCurrency(displayNW)} />
          {sinceSnapshot?.estimate && sinceSnapshot.estimate.change !== 0 && (
            <p className="text-caption text-muted -mt-1">
              ≈ {formatCurrency(displayNW + sinceSnapshot.estimate.change)} with
              current balances ({sinceSnapshot.estimate.change >= 0 ? "+" : "−"}
              {formatCurrency(Math.abs(sinceSnapshot.estimate.change))} since
              the snapshot)
            </p>
          )}
        </div>
        <button
          onClick={(e) => {
            e.preventDefault();
            setUseMarket(!useMarket);
          }}
          className="bg-surface-elevated hover:bg-surface-strong text-muted rounded-full px-2 py-0.5 text-xs transition-colors"
        >
          {useMarket ? "Market" : "Cost Basis"}
        </button>
      </div>
      <div className="mt-2 space-y-1 text-sm">
        <div className="flex justify-between">
          <span className="text-muted">All accounts</span>
          <span className="text-primary">
            {formatCurrency(data.portfolioTotal)}
          </span>
        </div>
        <PlanPaceLine
          actual={data.portfolioTotal + (sinceSnapshot?.estimate?.change ?? 0)}
          day={
            sinceSnapshot?.estimate ? calendarDateOf(today) : data.snapshotDate
          }
          lastFinalized={data.lastFinalized ?? null}
        />
        {data.hasHouse && (
          <div className="flex justify-between">
            <span className="text-muted">
              Home ({useMarket ? "est." : "cost"})
            </span>
            <span className="text-primary">{formatCurrency(homeValue)}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-muted">Cash</span>
          <span className="text-primary">
            {currencyOrDash(enteredCash(data))}
          </span>
        </div>
        {data.otherAssetItems.length > 0 &&
          data.otherAssetItems.map((item) => (
            <div key={item.name} className="flex justify-between">
              <span className="text-muted">{item.name}</span>
              <span className="text-primary">{formatCurrency(item.value)}</span>
            </div>
          ))}
        {data.hasHouse && (
          <div>
            <div className="flex justify-between">
              <FocusLink
                focus={{ topic: "mortgage" }}
                className="text-muted hover:underline"
              >
                Mortgage
              </FocusLink>
              <span className="text-red-600">
                -{formatCurrency(data.mortgageBalance)}
              </span>
            </div>
            <MortgagePayoff />
          </div>
        )}
        {data.otherLiabilities > 0 && (
          <div className="flex justify-between">
            <span className="text-muted">Other debts</span>
            <span className="text-red-600">
              -{formatCurrency(data.otherLiabilities)}
            </span>
          </div>
        )}
      </div>
      <WarningBox warnings={data.warnings} className="mt-2" />
      {freshnessParts.length > 0 && (
        <p className="text-caption text-faint mt-1">
          {freshnessParts.join(" · ")}
        </p>
      )}
    </Card>
  );
}

export const NetWorthCard = memo(NetWorthCardImpl);
