"use client";

/** Two of Historical's years side by side, one card per section. The same page prints. */
import { useState } from "react";
import Link from "next/link";
import { skipToken } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Disclaimer } from "@/components/ui/disclaimer";
import { EmptyState } from "@/components/ui/empty-state";
import { EMPTY_PAGE_LINKS } from "@/lib/config/display-labels/empty-pages";
import { PageHeader } from "@/components/ui/page-header";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import { SkeletonChart } from "@/components/ui/skeleton";
import { SectionCard } from "@/components/year-compare/section-card";
import { SpendingCard } from "@/components/year-compare/spending-card";
import {
  YearPickers,
  type PickedYears,
} from "@/components/year-compare/year-pickers";
import {
  comparePairLabel,
  YEAR_COMPARE_WORDS,
} from "@/lib/config/display-labels/year-compare";
import { trpc } from "@/lib/trpc";
import { formatDate } from "@/lib/utils/format";

export function CompareContent() {
  const [picked, setPicked] = useState<PickedYears>();
  const reading = trpc.projection.readings.getYearCompare.useQuery(picked, {
    placeholderData: (prev) => prev,
    // Re-read each time it opens: this year's savings rate counts the contributions and pay set up
    // on other pages.
    staleTime: 0,
  });
  const shown = reading.data?.pair;
  const spending = trpc.projection.readings.getYearCompareSpending.useQuery(
    shown ? { yearA: shown.earlier.year, yearB: shown.later.year } : skipToken,
  );
  if (queryPending(reading) || !reading.data)
    return (
      <QueryBoundary
        query={reading}
        what="the year comparison"
        fallback={<SkeletonChart height={256} />}
      />
    );

  const { recorded, pair, sections, ahead, today } = reading.data;
  if (!pair || !sections)
    return (
      <>
        <PageHeader title="Compare Years" />
        <EmptyState
          message={YEAR_COMPARE_WORDS.noYears}
          link={EMPTY_PAGE_LINKS.snapshot}
        />
      </>
    );

  const { earlier, later } = pair;
  return (
    <div data-reading="yearCompare">
      <PageHeader
        title="Compare Years"
        subtitle={
          <>
            <p>{comparePairLabel(pair)}</p>
            <p className="hidden print:block">
              Printed {formatDate(today, "long")}
            </p>
            <Link
              href="/historical"
              className="text-xs text-blue-600 hover:underline print:hidden"
            >
              Back to Historical
            </Link>
          </>
        }
      >
        <div className="flex flex-wrap items-center gap-2 print:hidden">
          {recorded.length > 1 && (
            <YearPickers
              recorded={recorded}
              picked={picked ?? { yearA: later.year, yearB: earlier.year }}
              onPick={setPicked}
            />
          )}
          <Button
            variant="secondary"
            size="sm"
            disabled={reading.isPlaceholderData || spending.isLoading}
            onClick={() => window.print()}
          >
            Print
          </Button>
        </div>
      </PageHeader>
      {recorded.length === 1 && (
        <p role="status" className="text-muted mb-4 text-sm">
          {YEAR_COMPARE_WORDS.oneYear}
        </p>
      )}
      <SectionCard section={sections.netWorth} pair={pair} />
      <SectionCard section={sections.investments} pair={pair} />
      <SectionCard section={sections.contributions} pair={pair} />
      <SectionCard section={sections.pay} pair={pair} />
      <SectionCard section={sections.taxes} pair={pair} />
      <SectionCard section={sections.savingsRate} pair={pair} />
      <SpendingCard query={spending} />
      <SectionCard section={sections.outlook} pair={pair} />
      {ahead && <SectionCard section={ahead} pair={pair} />}
      <Disclaimer className="hidden print:block" />
    </div>
  );
}
