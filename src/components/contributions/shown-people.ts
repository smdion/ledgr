/** The people a contribution surface lists in a view, each with the cards that view shows. */
import { withCardsIn } from "@/lib/pure/contributions/ended-job-money";
import {
  type SavingsDollars,
  savingsWithoutExtraPayday,
  withoutExtraPayday,
} from "@/lib/pure/contributions/extra-payday-money";
import type { ViewMode } from "@/lib/pure/contributions/view-mode";
import {
  type ContributionPeriod,
  householdPeriodsPerYear,
} from "./contrib-period-toggle";

type Person = Parameters<typeof withoutExtraPayday>[0] & {
  checksThisYear: number;
  accountTypes: { endedJob?: true | undefined }[];
};

/** Everyone with a card in the view, or whom `counts` names, and the household's paychecks a
 *  year. A person no job pays this year reads per paycheck at the household's. Per paycheck,
 *  their money leaves out an extra payday's: `checksThisYear` counts the regular checks. */
export function shownPeople<P extends Person>(
  all: readonly P[],
  viewMode: ViewMode,
  period: ContributionPeriod,
  counts: (person: P) => boolean = () => false,
): { people: P[]; avgPeriodsPerYear: number } {
  const people = withCardsIn(all, viewMode).filter(
    (p) => p.accountTypes.length > 0 || counts(p),
  );
  const avgPeriodsPerYear = householdPeriodsPerYear(
    people.map((p) => p.checksThisYear),
  );
  return {
    people: people.map((p) => ({
      ...(period === "paycheck" ? withoutExtraPayday(p, viewMode) : p),
      checksThisYear: p.checksThisYear || avgPeriodsPerYear,
    })),
    avgPeriodsPerYear,
  };
}

/** The savings rate reading whose dollars a period divides (shownPeople's rule). */
export const savedIn = <R extends SavingsDollars>(
  reading: R,
  period: ContributionPeriod,
): R => (period === "paycheck" ? savingsWithoutExtraPayday(reading) : reading);

/** Whether a card has employer money to show in a view: planned, or an ended job's so far. */
export const showsMatch = (
  card: {
    employerMatch: number;
    views: Record<ViewMode, { employerMatch: number }>;
  },
  viewMode: ViewMode,
) => card.employerMatch > 0 || card.views[viewMode].employerMatch > 0;
