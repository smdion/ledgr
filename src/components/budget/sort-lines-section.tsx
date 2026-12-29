"use client";

/** The Budget page's sorting section: each line nobody has sorted, with what its name suggests. */
import { Button } from "@/components/ui/button";
import { CollapsibleSection } from "@/components/ui/collapsible-section";
import { FocusTarget } from "@/components/ui/focus-target";
import { COUNTS_AS_LABELS, SORT_LINES_WORDS } from "@/lib/config/counts-as";
import { useFocusReveal } from "@/lib/hooks/use-focus";
import { budgetItemAmount } from "@/lib/pure/budget/item-amount";
import { suggestCountsAs } from "@/lib/pure/budget/suggest-counts-as";
import { formatCurrency } from "@/lib/utils/format";
import { CountsAsSelect, type CountsAsChoice } from "./counts-as-controls";
import type { RawItem } from "./types";

export function SortLinesSection({
  items,
  activeColumn,
  numCols,
  onSetCountsAs,
  isSaving,
}: {
  /** Every line of the budget, not only the ones scrolled into view. */
  items: readonly RawItem[];
  activeColumn: number;
  numCols: number;
  onSetCountsAs: (items: CountsAsChoice[]) => void;
  isSaving: boolean;
}) {
  const [open, setOpen] = useFocusReveal("unsortedBudgetLines");
  // A line linked to a contribution counts as that contribution.
  const own = items.filter((i) => i.contributionAccountId == null);
  const unsorted = own
    .filter((i) => i.countsAs === null)
    .map((item) => ({ item, suggested: suggestCountsAs(item.subcategory) }));
  if (unsorted.length === 0 && !open) return null;

  const suggestions = unsorted.flatMap(({ item, suggested }) =>
    suggested ? [{ id: item.id, countsAs: suggested }] : [],
  );
  return (
    <FocusTarget topic="unsortedBudgetLines" className="mb-4">
      <CollapsibleSection
        title={SORT_LINES_WORDS.title}
        meta={SORT_LINES_WORDS.left(unsorted.length, own.length)}
        open={open}
        onToggle={() => setOpen(!open)}
      >
        <ul className="divide-subtle divide-y">
          {unsorted.map(({ item, suggested }) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-2 py-2"
            >
              <div className="min-w-0">
                <div className="text-primary text-sm font-medium">
                  {item.subcategory}
                </div>
                <div className="text-muted text-xs">
                  {item.category} ·{" "}
                  {formatCurrency(
                    budgetItemAmount(item.amounts, activeColumn, numCols),
                  )}
                  /mo
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {suggested ? (
                  <Button
                    variant="secondary"
                    size="xs"
                    disabled={isSaving}
                    aria-label={`Accept ${COUNTS_AS_LABELS[suggested]} for ${item.subcategory}`}
                    onClick={() =>
                      onSetCountsAs([{ id: item.id, countsAs: suggested }])
                    }
                  >
                    Accept {COUNTS_AS_LABELS[suggested]}
                  </Button>
                ) : (
                  <span className="text-muted text-xs">
                    {SORT_LINES_WORDS.noSuggestion}
                  </span>
                )}
                <CountsAsSelect
                  label={`Sort ${item.subcategory}`}
                  placeholder="Choose…"
                  value={null}
                  onChoose={(countsAs) =>
                    onSetCountsAs([{ id: item.id, countsAs }])
                  }
                />
              </div>
            </li>
          ))}
        </ul>
        {suggestions.length > 0 && (
          <Button
            size="sm"
            className="mt-3"
            disabled={isSaving}
            onClick={() => onSetCountsAs(suggestions)}
          >
            {SORT_LINES_WORDS.acceptAll(suggestions.length)}
          </Button>
        )}
        {unsorted.length > 0 && (
          <p className="text-muted mt-3 text-xs">{SORT_LINES_WORDS.note}</p>
        )}
      </CollapsibleSection>
    </FocusTarget>
  );
}
