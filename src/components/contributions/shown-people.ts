/** The people a contribution surface lists in a view, each with the cards that view shows. */
import { cardsIn } from "@/lib/pure/contributions/ended-job-money";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import { householdPeriodsPerYear } from "./contrib-period-toggle";

type Person = {
  accountTypes: { endedJob?: true | undefined }[];
  checksThisYear: number;
};

/** Everyone with a card in the view (cardsIn), or whom `counts` names, and the household's
 *  paychecks a year. A person no job pays this year reads per paycheck at the household's. */
export function shownPeople<P extends Person>(
  all: readonly P[],
  viewMode: ViewMode,
  counts: (person: P) => boolean = () => false,
): { people: P[]; avgPeriodsPerYear: number } {
  const people = all
    .map((p) => ({ ...p, accountTypes: cardsIn(p.accountTypes, viewMode) }))
    .filter((p) => p.accountTypes.length > 0 || counts(p));
  const avgPeriodsPerYear = householdPeriodsPerYear(
    people.map((p) => p.checksThisYear),
  );
  return {
    people: people.map((p) => ({
      ...p,
      checksThisYear: p.checksThisYear || avgPeriodsPerYear,
    })),
    avgPeriodsPerYear,
  };
}

/** Whether a card has employer money to show in a view: planned, or an ended job's so far. */
export const showsMatch = (
  card: {
    employerMatch: number;
    views: Record<ViewMode, { employerMatch: number }>;
  },
  viewMode: ViewMode,
) => card.employerMatch > 0 || card.views[viewMode].employerMatch > 0;
