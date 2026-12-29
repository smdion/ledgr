import type { MixSource } from "@/lib/config/published-mix";
import { formatPercent, formatPoints } from "@/lib/utils/percent";

const percent = (rate: number) => formatPercent(rate, 1);

/** Where the Money Guy rate comes from. Its page shows no date, so the line says when it was
 *  read. */
export const ownRatesSource = (file: {
  sourceName: string;
  sourceUrl: string;
  readOn: string;
}): MixSource => ({
  publisher: "Money Guy",
  product: "growth rate by age",
  document: file.sourceName,
  date: `read on ${file.readOn}`,
  url: file.sourceUrl,
  note: "The page shows no date.",
});

/** The Money Guy pick's own lines (rates are fractions). `compared`: what its mix alone would grow
 *  at, today and when the plan retires. */
export const OWN_RATES_TEXT = {
  rule: (rule: {
    startAge: number;
    startRate: number;
    endAge: number;
    endRate: number;
  }) =>
    `The plan grows at one rate every year, before and after retirement, and the Simulation's returns swing around it. The primary person's age today sets it: ${percent(rule.startRate)} at ${rule.startAge} or younger, ${formatPoints((rule.startRate - rule.endRate) / (rule.endAge - rule.startAge))} lower for each year of age, ${percent(rule.endRate)} at ${rule.endAge} or older. It includes inflation.`,
  today: (
    today: { age: number; rate: number; growsInAYear: number },
    rule: { startAge: number; endAge: number },
  ) =>
    `At age ${today.age} that is ${percent(today.rate)}, compounded monthly, which grows ${percent(today.growsInAYear)} in a year.${today.age >= rule.startAge && today.age < rule.endAge ? ` Each January the rate for the whole plan drops, until age ${rule.endAge}.` : ""}`,
  compared: (
    plan: { age: number; retirementAge: number },
    mixRates: { now: number; atRetirement: number },
    onForecasts: boolean,
  ) =>
    `This is Money Guy's published rate, not a forecast. ${onForecasts ? "On market history" : "On your asset class figures"}, the Balanced mix would grow at about ${percent(mixRates.now)} a year now${plan.age < plan.retirementAge ? ` and ${percent(mixRates.atRetirement)} at age ${plan.retirementAge}` : ""}, including your plan's inflation.`,
  swings: "The swings from year to year come from the Balanced mix below.",
} as const;

/** The typed rates' own lines: what grows at them, who shares them, and which ages a row covers. */
export const TYPED_RATES_TEXT = {
  uses: "Your own yearly growth rates, inflation included. Each year the plan grows at the rate for the primary person's age, before and after retirement, and the Simulation's returns swing around the same rate.",
  swings: "The swings from year to year come from the Balanced mix.",
  shared:
    "There is one set of rates: every Retirement profile that chooses them grows at the same ones.",
  ranges:
    "A rate applies from its age until the next age in the table. The last rate applies to every age after it. No age before the first one has a rate, so the first age must be the primary person's age today or younger. A row with the same rate as the one before it is merged into it.",
  edit: "Click any rate to edit; enter 7 for 7%.",
  empty: "No rates typed yet.",
  adminOnly: "An admin can type and edit these rates.",
} as const;

/** A built-in mix's own lines, beside its published source. `limited`: the ages Fewer stocks holds
 *  Balanced's stocks instead of its own rule's. */
export const BUILT_IN_MIX_TEXT = {
  ownVersion:
    "Your own version. Every profile on this mix gets the same numbers at the same ages.",
  shownFor: (retirementAge: number | null) =>
    retirementAge === null
      ? "Shown for retiring at 65. Each profile's mix follows its own retirement age."
      : `Shown for your active profile, retiring at ${retirementAge}. Each profile's mix follows its own retirement age.`,
  limited: ({ from, to }: { from: number; to: number }) =>
    `${from === to ? `At age ${from}` : `From age ${from} to ${to}`}, Bogle's rule would hold more stocks than Balanced, so this mix holds the same share of stocks as Balanced.`,
  savingYourOwn:
    "Saving makes this your own version. Every profile on this mix then gets these numbers at these ages, whatever its retirement age.",
  goBackTo: (shortName: string) => `Go back to ${shortName}`,
} as const;
