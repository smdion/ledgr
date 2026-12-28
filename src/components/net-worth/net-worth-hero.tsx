"use client";

/** The Net Worth page's hero: today's net worth, its live estimate and the home value it counts. */

import type { ReactNode } from "react";
import { formatCurrency, formatDate } from "@/lib/utils/format";
import type { RouterOutputs } from "@/lib/trpc";
import { NoSnapshotNote } from "@/components/net-worth/no-snapshot-note";

type LiveSinceSnapshot =
  RouterOutputs["investments"]["getLiveSinceSnapshot"] | undefined;

function LiveEstimateLine({
  displayNetWorth,
  liveSinceSnapshot,
}: {
  displayNetWorth: number;
  liveSinceSnapshot: LiveSinceSnapshot;
}) {
  const today = liveSinceSnapshot?.estimate;
  if (!today || !liveSinceSnapshot.snapshotDate) return null;
  return (
    <p className="mt-1 text-sm opacity-85">
      ≈ {formatCurrency(displayNetWorth + today.change)} with current balances (
      {today.change >= 0 ? "+" : "−"}
      {formatCurrency(Math.abs(today.change))} since your{" "}
      {formatDate(liveSinceSnapshot.snapshotDate, "medium")} snapshot,{" "}
      {today.accounts} linked account{today.accounts === 1 ? "" : "s"}
      {today.estimatedTo
        ? `, ${today.estimateIsPartial ? "partly " : ""}estimated to the ${formatDate(today.estimatedTo, "medium")} close`
        : ""}
      )
    </p>
  );
}

/** `displayNetWorth` is null with no portfolio snapshot: the hero shows the note. */
export function NetWorthHero({
  displayNetWorth,
  liveSinceSnapshot,
  hasHouse,
  useMarketValue,
  toggle,
}: {
  displayNetWorth: number | null;
  liveSinceSnapshot: LiveSinceSnapshot;
  hasHouse: boolean;
  useMarketValue: boolean;
  toggle: ReactNode;
}) {
  return (
    <div className="from-solid-accent-hover to-solid-accent-deep text-on-solid mb-8 rounded-xl bg-gradient-to-r p-6">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-sm tracking-wide uppercase opacity-85">Net Worth</p>
        {toggle}
      </div>
      {displayNetWorth === null ? (
        <NoSnapshotNote className="text-lg opacity-85" />
      ) : (
        <>
          <p className="text-3xl font-bold sm:text-4xl">
            {formatCurrency(displayNetWorth)}
          </p>
          <LiveEstimateLine
            displayNetWorth={displayNetWorth}
            liveSinceSnapshot={liveSinceSnapshot}
          />
        </>
      )}
      {hasHouse && (
        <p className="mt-1 text-sm opacity-85">
          {useMarketValue
            ? "Using current market value for home"
            : "Using purchase price + improvements for home"}
        </p>
      )}
    </div>
  );
}
