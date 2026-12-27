/** Compare Years' spending. It loads apart from the page's other sections, because a year Ledgr
 *  hasn't synced is read from the budget app. */
import type { ReactNode } from "react";
import { Card } from "@/components/ui/card";
import {
  QueryBoundary,
  queryPending,
  type BoundaryQuery,
} from "@/components/ui/query-boundary";
import { SkeletonChart } from "@/components/ui/skeleton";
import { SectionHeading } from "@/components/ui/section-heading";
import {
  YEAR_SPENDING_TABLES,
  YEAR_SPENDING_TITLE,
} from "@/lib/config/display-labels/year-compare-spending";
import type { YearSpendingReading } from "@/lib/pure/budget/year-spend";
import { CompareTable } from "./section-card";

const frame = (body: ReactNode) => (
  <Card
    title={YEAR_SPENDING_TITLE}
    titleAs="h2"
    className="mb-6"
    reading="yearCompareSpending"
  >
    {body}
  </Card>
);

export function SpendingCard({
  query,
}: {
  query: BoundaryQuery & { data: YearSpendingReading | undefined };
}) {
  if (queryPending(query) || !query.data)
    return (
      <QueryBoundary
        query={query}
        what="the two years' spending"
        fallback={<SkeletonChart height={256} />}
        frame={frame}
      />
    );
  const { spending, sentence, notes } = query.data;
  const said = (spending ? notes : [sentence, ...notes]).map((note) => (
    <p key={note} className="text-muted mb-1 text-xs">
      {note}
    </p>
  ));
  if (!spending) return frame(said);
  const { columns, total, ...tables } = spending;
  const shown = { ...tables, categories: [...tables.categories, total] };
  return frame(
    <>
      {said}
      {YEAR_SPENDING_TABLES.filter(({ rows }) => shown[rows].length > 0).map(
        ({ rows, title, head, note }) => (
          <section key={rows} className="mt-4" aria-label={title}>
            <SectionHeading as="h3">{title}</SectionHeading>
            {note && <p className="text-muted mt-1 text-xs">{note}</p>}
            <CompareTable head={head} columns={columns} rows={shown[rows]} />
          </section>
        ),
      )}
    </>,
  );
}
