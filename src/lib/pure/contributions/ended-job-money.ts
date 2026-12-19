/** An ended job's line on a person's cards, as the views and the savings rate read it. */
import { sumBy } from "@/lib/utils/math";
import type { ViewMode } from "./view-mode";

/** An ended job's own money so far, by tax side. */
export type EndedJobMoney = {
  preTax: number;
  taxFree: number;
  afterTax: number;
  hsa: number;
};

/** A card; `endedJob` only on an ended job's line (addEndedJobLines). */
type Card = { endedJob?: EndedJobMoney | undefined };

/** The cards a view shows. Projected is the current jobs' year, so no ended job's line. */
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

/** The ended jobs' money a view counts on these cards, by tax side and in all. */
export function endedJobMoneyIn(cards: readonly Card[], viewMode: ViewMode) {
  const lines = cardsIn(cards, viewMode).flatMap((c) => c.endedJob ?? []);
  const money: EndedJobMoney = {
    preTax: sumBy(lines, (l) => l.preTax),
    taxFree: sumBy(lines, (l) => l.taxFree),
    afterTax: sumBy(lines, (l) => l.afterTax),
    hsa: sumBy(lines, (l) => l.hsa),
  };
  const { preTax, taxFree, afterTax, hsa } = money;
  return { ...money, total: preTax + taxFree + afterTax + hsa };
}
