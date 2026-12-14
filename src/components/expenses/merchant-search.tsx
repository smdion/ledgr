"use client";

/** The Expenses page's search for spending at one merchant: the merchant spending reading,
 *  asked once a search is made. */
import { useState, type FormEvent } from "react";
import { CardBoundary } from "@/components/dashboard/utils";
import { FormInput, FormSelect } from "@/components/forms";
import { Button } from "@/components/ui/button";
import {
  BEFORE_HISTORY,
  SYNCED_YEARS_ENTRY,
} from "@/lib/config/display-labels/merchant-spending";
import { QueryBoundary, queryPending } from "@/components/ui/query-boundary";
import {
  earlierSearchYears,
  MERCHANT_SEARCH_MAX,
  merchantSearchable,
} from "@/lib/pure/budget/merchant-spend";
import { trpc } from "@/lib/trpc";
import { formatCurrency } from "@/lib/utils/format";

function Search({ thisYear }: { thisYear: number }) {
  const [merchant, setMerchant] = useState("");
  // "" searches the synced years; a year asks for everything since it.
  const [since, setSince] = useState("");
  const [asked, setAsked] = useState<{
    search: string;
    fromYear?: number;
  } | null>(null);
  const query = trpc.projection.readings.getMerchantSpending.useQuery(
    asked ?? { search: "" },
    { enabled: asked !== null },
  );
  const searchable = merchantSearchable(merchant);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (!searchable) return;
    const next = {
      search: merchant,
      ...(since ? { fromYear: Number(since) } : {}),
    };
    // The same search again asks again: earlier years may be given this time.
    if (next.search === asked?.search && next.fromYear === asked.fromYear)
      void query.refetch();
    else setAsked(next);
  };
  const reading = asked ? query.data : undefined;

  return (
    <div
      data-reading="merchantSpending"
      className="bg-surface-primary mt-4 rounded-lg border p-4"
    >
      <h3 className="text-muted mb-3 text-xs font-semibold tracking-wider uppercase">
        Spending at a Merchant
      </h3>
      <form onSubmit={submit} className="flex flex-wrap items-end gap-3">
        <label className="text-secondary text-sm">
          Merchant
          <FormInput
            type="text"
            value={merchant}
            maxLength={MERCHANT_SEARCH_MAX}
            onChange={(e) => setMerchant(e.target.value)}
          />
        </label>
        <label className="text-secondary text-sm">
          Look back
          <FormSelect value={since} onChange={(e) => setSince(e.target.value)}>
            <option value="">{SYNCED_YEARS_ENTRY}</option>
            {earlierSearchYears(thisYear).map((year) => (
              <option key={year} value={year}>
                Since {year}
              </option>
            ))}
          </FormSelect>
        </label>
        <Button type="submit" size="sm" disabled={!searchable}>
          Search
        </Button>
      </form>
      {queryPending(query) && (
        <QueryBoundary
          query={query}
          what="the search"
          fallback={<p className="text-muted mt-3 text-sm">Searching…</p>}
        />
      )}
      {reading && (
        <div className="mt-3 text-xs">
          <p className="text-secondary">{reading.sentence}</p>
          {reading.years.length > 0 && (
            <table className="mt-2 border-collapse">
              <thead>
                <tr className="border-strong text-muted border-b-2">
                  <th className="py-2 pr-3 text-left font-medium">Year</th>
                  <th className="px-3 py-2 text-right font-medium">Spent</th>
                  <th className="px-3 py-2 text-right font-medium">
                    Transactions
                  </th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {reading.years.map((y) => (
                  <tr key={y.year} className="border-subtle border-b">
                    <td className="py-1.5 pr-3">
                      {y.source === "fetched" ? `${y.year} (fetched)` : y.year}
                    </td>
                    {y.spent === null ? (
                      <td colSpan={2} className="text-muted px-3 py-1.5">
                        {BEFORE_HISTORY}
                      </td>
                    ) : (
                      <>
                        <td className="px-3 py-1.5 text-right">
                          {formatCurrency(y.spent)}
                        </td>
                        <td className="px-3 py-1.5 text-right">{y.count}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {reading.years.some((y) => y.source === "fetched") && (
            <p className="text-faint mt-2">
              Fetched years were read from the budget app for this search and
              aren&apos;t stored.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export function MerchantSearch({ thisYear }: { thisYear: number }) {
  return (
    <CardBoundary title="Spending at a Merchant">
      <Search thisYear={thisYear} />
    </CardBoundary>
  );
}
