/** Which views show an ended job's line on a person's cards. */
import type { ViewMode } from "./view-mode";

/** A card; `endedJob` only on the line of an ended job or a contribution switched off
 *  (addPastMoneyLines). */
type Card = { endedJob?: true | undefined };

/** The cards the plan's year counts: the current jobs'. An ended job's line plans $0; its money
 *  still counts toward the limit (limitSums). */
export const currentCards = <C extends Card>(cards: readonly C[]): C[] =>
  cards.filter((c) => !c.endedJob);

/** The cards a view shows. Projected is the current jobs' year, so no ended job's line. */
export const cardsIn = <C extends Card>(
  cards: readonly C[],
  viewMode: ViewMode,
): C[] => (viewMode === "projected" ? currentCards(cards) : [...cards]);
