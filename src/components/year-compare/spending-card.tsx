/** Compare Years' spending. It loads apart from the page's other sections, because a year Ledgr
 *  hasn't synced is read from the budget app. */
import type { ComponentProps, ReactNode } from "react";
import { Card } from "@/components/ui/card";
import {
  QueryBoundary,
  queryPending,
  type BoundaryQuery,
} from "@/components/ui/query-boundary";
import { SkeletonChart } from "@/components/ui/skeleton";
import { SectionHeading } from "@/components/ui/section-heading";
import {
  YEAR_BUDGET_TABLE,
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
  const { spending, budget, sentence, notes } = query.data;
  const said = [
    ...(spending ? [] : [sentence]),
    ...notes,
    ...(budget?.notes ?? []),
  ].map((note) => (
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
      {YEAR_SPENDING_TABLES.map(({ rows, ...table }) => (
        <TitledTable
          key={rows}
          {...table}
          columns={columns}
          rows={shown[rows]}
        />
      ))}
      {(["earlier", "later"] as const).map((side) => {
        const year = budget?.years[side];
        return (
          year && (
            <TitledTable
              key={side}
              {...YEAR_BUDGET_TABLE}
              title={YEAR_BUDGET_TABLE.title(columns[side])}
              head="Category"
              rows={[...year.rows, year.total]}
            />
          )
        );
      })}
    </>,
  );
}

/** One of the card's tables under its title and note; nothing with no rows. */
function TitledTable({
  title,
  note,
  ...table
}: ComponentProps<typeof CompareTable> & {
  title: string;
  note: string | null;
}) {
  if (table.rows.length === 0) return null;
  return (
    <section className="mt-4" aria-label={title}>
      <SectionHeading as="h3">{title}</SectionHeading>
      {note && <p className="text-muted mt-1 text-xs">{note}</p>}
      <CompareTable {...table} />
    </section>
  );
}
