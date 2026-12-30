/** Which views show an ended job's line on a person's cards. */
import type { ViewMode } from "./view-mode";

/** A card; `endedJob` only on the line of an ended job or a contribution switched off
 *  (addPastMoneyLines). */
type Card = { endedJob?: true | undefined };

/** The cards a view shows. Projected is the current jobs' year, so no ended job's line;
 *  its money still counts toward the limit there (limitSums). */
export function cardsIn<C extends Card>(
  cards: readonly C[],
  viewMode: ViewMode,
): C[] {
  return cards.filter((c) => viewMode !== "projected" || !c.endedJob);
}

/** The people, each with the cards a view shows (cardsIn). */
export function withCardsIn<C extends Card, P extends { accountTypes: C[] }>(
  people: readonly P[],
  viewMode: ViewMode,
): P[] {
  return people.map((p) => ({
    ...p,
    accountTypes: cardsIn(p.accountTypes, viewMode),
  }));
}
