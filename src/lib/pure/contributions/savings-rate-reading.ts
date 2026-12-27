/**
 * The savings rate reading: householdSavings with and without the employer match, the
 * switches (match, Portfolio money, the high-income line) that pick which one leads, and the
 * Financial Checkup's light. Every surface that shows the rate reads it (savingsRateReading).
 */
import { SAVINGS_RATE_SENTENCES } from "@/lib/config/display-labels/savings-rate-sentences";
import { personSavedIn, personSavingsRate } from "./contributions-reading";
import type { ViewMode } from "./view-mode";
import { extraPaydayByGroup } from "./extra-payday-money";
import {
  countedPeople,
  householdSavings,
  householdTotalCompensation,
  isHighIncomeHousehold,
  type SavingsRatePerson,
} from "./savings-rate";
import { excludesSavingsMatch } from "./savings-match-switch";
import { savingsRateBarsOf, savingsRateLevel } from "./savings-rate-bars";

/** Who counts: countedPeople, or one person without the joint accounts. A person with only an
 *  ended job's line has $0 of pay and money in Projected. */
export type SavingsRatePeople = "withJob" | { personId: number };

export type SavingsRateChoices = {
  viewMode: ViewMode;
  people?: SavingsRatePeople;
  /** A browser's own switches, over the saved ones. */
  match?: "auto" | "include" | "exclude";
  includePortfolio?: boolean;
};

type Summary = {
  people: (SavingsRatePerson & { person: { id: number }; result: unknown })[];
  jointAccountTypes: Parameters<typeof householdSavings>[1];
  /** Ended jobs' pay whose money only joint cards hold; absent when there is none. */
  jointEndedPay?: number | undefined;
  /** The summary's notes: rows it counts as $0 or leaves out. */
  unknownTypeNotes: string[];
};

/** The saved switches and Checkup bars as stored (any JSON; unset is null), and the
 *  high-income line in effect. */
export type SavedSavingsRateSettings = {
  match: unknown;
  includePortfolio: unknown;
  highIncomeLine: number;
  bars: unknown;
};

export function savingsRateReadingOf(
  summary: Summary,
  saved: SavedSavingsRateSettings,
  choices: SavingsRateChoices,
) {
  const { viewMode, people: who = "withJob" } = choices;
  const { highIncomeLine } = saved;
  // Everyone's pay, whoever counts below; stored values read as the switches read them.
  const highIncome = isHighIncomeHousehold(
    householdTotalCompensation(summary.people),
    highIncomeLine,
  );
  const matchSwitch = choices.match ?? saved.match;
  const excludeMatch = excludesSavingsMatch(matchSwitch, highIncome);
  const includePortfolio = Boolean(
    choices.includePortfolio ?? saved.includePortfolio ?? true,
  );
  const one = typeof who === "object";
  const people = one
    ? summary.people.filter((p) => p.person.id === who.personId)
    : countedPeople(summary.people);
  const joint = one ? [] : summary.jointAccountTypes;
  // Projected is the current jobs' year: no ended job's pay.
  const jointPay =
    one || viewMode === "projected" ? undefined : summary.jointEndedPay;
  // `all` keeps the Portfolio group whatever the switch says; `counted` is the rate.
  const side = (withoutMatch: boolean) => ({
    all: householdSavings(people, joint, viewMode, {
      excludeMatch: withoutMatch,
      jointPay,
    }),
    counted: householdSavings(people, joint, viewMode, {
      excludeMatch: withoutMatch,
      includePortfolio,
      jointPay,
    }),
  });
  // Year to date, before the first check: pay is still to come this year, and none counts so far.
  const noPayYet = ({ totals: { views } }: SavingsRatePerson) =>
    viewMode === "ytd" &&
    views.ytd.compensation === 0 &&
    views.blended.compensation > 0;
  const withMatch = side(false);
  const withoutMatch = side(true);
  const kind: keyof typeof SAVINGS_RATE_SENTENCES =
    withMatch.all.compensation === 0
      ? people.some(noPayYet)
        ? "noPayYet"
        : "noPay"
      : excludeMatch
        ? matchSwitch === "exclude"
          ? "matchLeftOut"
          : "matchLeftOutAboveLine"
        : highIncome
          ? "matchCountedAboveLine"
          : "matchCounted";
  const leads =
    kind === "noPay" || kind === "noPayYet"
      ? "none"
      : excludeMatch
        ? "withoutMatch"
        : "withMatch";
  const bars = savingsRateBarsOf(saved.bars);
  const shown = excludeMatch ? withoutMatch : withMatch;
  const cards = people.flatMap((p) => p.accountTypes);
  const extraPayday = extraPaydayByGroup(cards, viewMode);
  return {
    viewMode,
    people: who,
    leads: leads satisfies "none" | "withoutMatch" | "withMatch",
    // The Checkup's light judges the rate the switches show, 0% with no pay.
    verdict: { kind, level: savingsRateLevel(shown.counted.rate, bars), bars },
    sentence: SAVINGS_RATE_SENTENCES[kind],
    notes: summary.unknownTypeNotes,
    switches: {
      excludeMatch,
      includePortfolio,
      highIncome,
      highIncomeLine,
    },
    withMatch,
    withoutMatch,
    /** The part of the groups' totals an extra payday adds, which a per-paycheck figure leaves out. */
    ...(extraPayday && { extraPayday }),
    /** Each person's own rate on the side the switches show, joint accounts left out. */
    perPerson: summary.people.map((p) => ({
      personId: p.person.id,
      noPayYet: noPayYet(p),
      rate: personSavingsRate(personSavedIn(p.totals.views[viewMode]), {
        excludeMatch,
        includePortfolio,
      }),
    })),
  };
}
