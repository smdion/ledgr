"use client";

import Link from "next/link";
import { trpc } from "@/lib/trpc";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { NoSnapshotNote } from "@/components/net-worth/no-snapshot-note";
import { todayFigures } from "@/components/net-worth/today-figures";
import type { useMilestones } from "@/lib/hooks/use-milestones";
import { useYearEndTargetingInput } from "@/lib/hooks/use-year-end-targeting";
import { sinceLastYear } from "@/lib/pure/advice/milestones/milestone-summaries";
import { enteredCash } from "@/lib/pure/net-worth/net-worth";
import { formatCurrency, formatDate } from "@/lib/utils/format";

const dollars = (amount: number | null) =>
  amount === null ? "—" : formatCurrency(amount, 0);

/** Net worth today, at the home's market value, and what it's made of: the Net Worth card's
 *  figures. `milestones` gives the last closed year's, as the Milestones page shows it. */
export function NetWorthLine({
  milestones,
}: {
  milestones: ReturnType<typeof useMilestones>;
}) {
  const summary = trpc.netWorth.computeSummary.useQuery(
    useYearEndTargetingInput(),
  );
  const { data } = summary;
  if (queryPending(summary) || !data)
    return (
      <QueryBoundary
        query={summary}
        what="net worth"
        fallback={
          <div className="h-16 animate-pulse space-y-2">
            <div className="bg-surface-strong h-8 w-40 rounded" />
            <div className="bg-surface-elevated h-4 w-3/4 rounded" />
          </div>
        }
      />
    );
  const link = (
    <Link
      href="/networth"
      className="text-caption ml-auto whitespace-nowrap text-blue-600 hover:underline"
    >
      Net Worth →
    </Link>
  );
  if (!data.result)
    return (
      <div className="flex items-baseline gap-3">
        <NoSnapshotNote />
        {link}
      </div>
    );

  const { displayNetWorth, displayHomeValue } = todayFigures(
    data.result,
    true,
    data.homeValueEstimated,
  );
  const before = milestones.input && sinceLastYear(milestones.input.years);
  const parts = [
    `Accounts ${dollars(data.portfolioTotal)}`,
    ...(data.hasHouse
      ? [`Home ${dollars(data.homeEntered ? displayHomeValue : null)}`]
      : []),
    `Cash ${dollars(enteredCash(data))}`,
    ...data.otherAssetItems.map((a) => `${a.name} ${dollars(a.value)}`),
    ...(data.mortgageBalance > 0
      ? [`Mortgage −${dollars(data.mortgageBalance)}`]
      : []),
    ...(data.otherLiabilities > 0
      ? [`Other debts −${dollars(data.otherLiabilities)}`]
      : []),
  ];
  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-3">
        <p className="text-primary text-2xl font-semibold tabular-nums">
          {dollars(displayNetWorth)}
        </p>
        <p className="text-secondary text-sm">
          net worth
          {before &&
            ` · ${dollars(before.netWorth[0])} at the end of ${before.fromYear}`}
        </p>
        {link}
      </div>
      <p className="text-muted mt-1 text-xs">{parts.join(" · ")}</p>
      {data.snapshotDate && (
        <p className="text-caption text-faint">
          As of {formatDate(data.snapshotDate, "medium")}
        </p>
      )}
    </div>
  );
}
