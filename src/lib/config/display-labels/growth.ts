import type { MixSource } from "@/lib/config/published-mix";
import { formatPercent } from "@/lib/utils/percent";
import { MONEY_GUY_BASED_RATES } from "./glide-path-names";

/** Settings' switch that centres the Simulation on the growth rate table, its tip, and the note
 *  when its stored value can't be read. */
export const SIMULATION_CENTRE_LABELS = {
  label: "Centre the Simulation on my rate table",
  tip: `On: a typical Simulation run grows at your growth rate table, like the Fixed-return plan. Off: it grows at your glide path's own returns. A profile on Money Guy always grows at ${MONEY_GUY_BASED_RATES}.`,
  unreadable:
    "The saved choice to centre the Simulation on your growth rate table can't be read by this version, so the Simulation isn't centred.",
} as const;

const percent = (rate: number) => formatPercent(rate, 1);

/** Where the Money Guy rates come from. Its page shows no date, so the line says when they were
 *  read. */
export const ownRatesSource = (file: {
  sourceName: string;
  sourceUrl: string;
  readOn: string;
}): MixSource => ({
  publisher: "Money Guy",
  product: "yearly growth rates by age",
  document: file.sourceName,
  date: `read on ${file.readOn}`,
  url: file.sourceUrl,
  note: "The page shows no date.",
});

/** The Money Guy pick's own lines (rates are fractions). `compared`: what its mix alone would grow
 *  at, today and when the plan retires. */
export const OWN_RATES_TEXT = {
  rule: (rule: { startAge: number; startRate: number; endRate: number }) =>
    `A typical Simulation run grows at ${MONEY_GUY_BASED_RATES}, which include inflation: ${percent(rule.startRate)} up to age ${rule.startAge}, sliding evenly to ${percent(rule.endRate)} when the plan retires, and ${percent(rule.endRate)} after.`,
  today: (today: { age: number; retirementAge: number; rate: number }) =>
    today.age < today.retirementAge
      ? `On this profile that is ${percent(today.rate)} a year now, at age ${today.age}. The slide ends at age ${today.retirementAge}.`
      : `This plan has retired, so that is ${percent(today.rate)} a year from now on.`,
  compared: (
    plan: { age: number; retirementAge: number },
    mixRates: { now: number; atRetirement: number },
    onForecasts: boolean,
  ) =>
    `These rates are based on Money Guy's, not on a forecast. ${onForecasts ? "On market history" : "On your asset class figures"}, the Balanced mix would grow at about ${percent(mixRates.now)} a year now${plan.age < plan.retirementAge ? ` and ${percent(mixRates.atRetirement)} at age ${plan.retirementAge}` : ""}, including your plan's inflation.`,
  swings: "The swings from year to year come from the Balanced mix below.",
  typedTable: "Your growth rate table sets only the Fixed-return plan.",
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
