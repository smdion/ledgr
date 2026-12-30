// The growth choice's own words, apart from the pickers' so the server's model reads them without
// the class history they show.
import type { SimulationPresetKey } from "@/lib/constants";
import { formatPercent } from "@/lib/utils/percent";
import {
  glidePathMixName,
  pickHasNoMixOfItsOwn,
  SIMULATION_PRESET_LABELS,
} from "./glide-path-names";

/** A Retirement profile's one growth setting, on its card, its chip and the report. */
export const GROWTH_CHOICE_NAME = "Growth choice";

/** The rate the plan grows at over its years (fractions, inflation included): one figure when it
 *  holds, the first and last years' when it moves with age. */
export const growthRateText = (
  first: { year: number; rate: number },
  later: readonly { year: number; rate: number }[],
) => {
  const from = formatPercent(first.rate, 1);
  const last = later.at(-1) ?? first;
  const holds = later.every((y) => formatPercent(y.rate, 1) === from);
  return `${holds ? `${from} every year` : `${from} in ${first.year}, ${formatPercent(last.rate, 1)} by ${last.year}`}, inflation included`;
};

/** A profile's growth choice by name while the household hasn't made it. */
export const NO_GROWTH_CHOICE_LABEL = "Not chosen yet";

/** The links to where the choice is made, and to where its rates are typed. */
export const CHOOSE_GROWTH = "Choose what it grows at";
export const TYPE_RATES = "Type your rates";

/** The question a profile with no growth choice asks. `before`: what its Simulation ran on until
 *  now (null: a value this version doesn't know), and whether the household typed growth rates. */
export const GROWTH_QUESTION = {
  title: "What should each Retirement profile grow at?",
  why: "The plan and the Simulation used to grow at different rates. Now each profile has one growth choice, and both use it. Ledgr doesn't pick it for you: until you choose, a profile has no plan to show.",
  before: (before: {
    simulation: { key: SimulationPresetKey; name: string } | null;
    typedRates: boolean;
  }) =>
    [
      `Until now, its plan grew at ${before.typedRates ? "the growth rates you typed in Settings" : "yearly rates based on Money Guy's"}`,
      before.simulation === null
        ? "."
        : `, and its Simulation ran on ${pickHasNoMixOfItsOwn(before.simulation.key) ? "" : "the "}${glidePathMixName(before.simulation.name, before.simulation.key)}.`,
    ].join(""),
  typedRates: `The growth rates you typed are kept. To go on growing at them, choose ${SIMULATION_PRESET_LABELS.typedRates}: the Simulation then uses them too.`,
  cantChoose: "An admin can choose.",
} as const;
