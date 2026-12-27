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
import { YEAR_SPENDING_TITLE } from "@/lib/config/display-labels/year-compare-spending";
import type { YearSpendingReading } from "@/lib/pure/budget/year-spend";
import { SectionCard } from "./section-card";

const frame = (body: ReactNode) => (
  <Card title={YEAR_SPENDING_TITLE} titleAs="h2" className="mb-6">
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
  return (
    <SectionCard
      title={YEAR_SPENDING_TITLE}
      reading="yearCompareSpending"
      head="Category"
      columns={spending.columns}
      rows={[...spending.categories, spending.total]}
    >
      {said}
    </SectionCard>
  );
}
