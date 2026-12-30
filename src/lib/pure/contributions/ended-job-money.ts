/** What the plan and the pages read of an ended job's line on a person's cards. */
import type { AccountTypeSnapshot } from "./summary.types";
import type { ViewMode } from "./view-mode";

/** A card; `endedJob` only on the line of an ended job or a contribution switched off
 *  (addPastMoneyLines). */
type Card = { endedJob?: true | undefined };

/** The cards the plan's year counts: the current jobs'. An ended job's line plans $0; its money
 *  still counts toward the limit (limitSums). */
export const currentCards = <C extends Card>(cards: readonly C[]): C[] =>
  cards.filter((c) => !c.endedJob);

/** A card as a page shows it in a view. An ended job's line plans $0, so Projected shows the money
 *  it did bring: its Year-end's. The limit it fills is the view's own. */
export function shownCard<
  C extends Card & Pick<AccountTypeSnapshot, "views" | "taxSides">,
>(card: C, viewMode: ViewMode): C {
  if (viewMode !== "projected" || !card.endedJob) return card;
  const { projected, blended } = card.views;
  const { employeeContrib, employerMatch, totalContrib } = blended;
  return {
    ...card,
    views: {
      ...card.views,
      projected: { ...projected, employeeContrib, employerMatch, totalContrib },
    },
    taxSides: { ...card.taxSides, projected: card.taxSides.blended },
  };
}
