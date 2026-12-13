/**
 * The savings rate reading: householdSavings with and without the employer match, and the
 * switches (match, Portfolio money, the high-income line) that pick which one leads. The
 * server's savingsRateReading is built on it; the pages call householdSavings themselves.
 */
import { SAVINGS_RATE_SENTENCES } from "@/lib/config/display-labels/savings-rate-sentences";
import type { ViewMode } from "./view-mode";
import {
  householdSavings,
  householdTotalCompensation,
  isHighIncomeHousehold,
  type SavingsRatePerson,
} from "./savings-rate";
import { excludesSavingsMatch } from "./savings-match-switch";

/** Who counts: pay above $0 (the Contributions page), a resolved job (the dashboard card,
 *  the snapshot, the Checkup), or one person without the joint accounts. */
export type SavingsRatePeople = "withPay" | "withJob" | { personId: number };

export type SavingsRateChoices = {
  viewMode: ViewMode;
  people: SavingsRatePeople;
  /** A browser's own switches, over the saved ones. */
  match?: "include" | "exclude";
  includePortfolio?: boolean;
};

type Summary = {
  people: (SavingsRatePerson & {
    person: { id: number };
    salary: number;
    result: unknown;
  })[];
  jointAccountTypes: Parameters<typeof householdSavings>[1];
  /** The summary's notes: rows it counts as $0 or leaves out. */
  unknownTypeNotes: string[];
};

/** The saved switches as stored (any JSON; unset is null) and the high-income line in effect. */
export type SavedSavingsRateSettings = {
  match: unknown;
  includePortfolio: unknown;
  highIncomeLine: number;
};

export function savingsRateReadingOf(
  summary: Summary,
  saved: SavedSavingsRateSettings,
  choices: SavingsRateChoices,
) {
  const { viewMode, people: who } = choices;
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
  const people = summary.people.filter((p) =>
    one
      ? p.person.id === who.personId
      : who === "withPay"
        ? p.salary > 0
        : p.result != null,
  );
  const joint = one ? [] : summary.jointAccountTypes;
  // `all` keeps the Portfolio group whatever the switch says; `counted` is the rate.
  const side = (withoutMatch: boolean) => ({
    all: householdSavings(people, joint, viewMode, {
      excludeMatch: withoutMatch,
    }),
    counted: householdSavings(people, joint, viewMode, {
      excludeMatch: withoutMatch,
      includePortfolio,
    }),
  });
  const withMatch = side(false);
  const kind: keyof typeof SAVINGS_RATE_SENTENCES =
    withMatch.all.compensation === 0
      ? "noPay"
      : excludeMatch
        ? matchSwitch === "exclude"
          ? "matchLeftOut"
          : "matchLeftOutAboveLine"
        : highIncome
          ? "matchCountedAboveLine"
          : "matchCounted";
  const leads =
    kind === "noPay" ? "none" : excludeMatch ? "withoutMatch" : "withMatch";
  return {
    viewMode,
    people: who,
    leads: leads satisfies "none" | "withoutMatch" | "withMatch",
    verdict: { kind },
    sentence: SAVINGS_RATE_SENTENCES[kind],
    notes: summary.unknownTypeNotes,
    switches: {
      excludeMatch,
      includePortfolio,
      highIncome,
      highIncomeLine,
    },
    withMatch,
    withoutMatch: side(true),
  };
}
