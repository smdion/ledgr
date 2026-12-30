import { SIMULATION_METHOD_FIGURES } from "@/lib/config/display-labels/simulation-method-figures";
import { ClassCorrelationsText } from "./class-correlations-text";

const { moneyGuyLast, moneyGuyChange } = SIMULATION_METHOD_FIGURES;

/** How the Simulation draws a year's return, what it centres on, and how the classes move
 *  together. */
export function ReturnSamplingText() {
  return (
    <>
      <p>
        Annual returns are sampled from a multivariate log-normal distribution.
        Each asset class has a compounded return and a yearly swing. The draws
        use the yearly average that compounds at that return. Returns are
        correlated using Cholesky decomposition of the asset class correlation
        matrix — when US equities drop, international equities tend to drop too,
        while US bonds move mostly on their own, as they have since 1961.
      </p>
      <p>
        Each profile has one growth choice, and the fixed-return plan and the
        Simulation both use it. On a mix, the plan grows each year at the rate a
        typical run of that mix compounds at, plus the plan&apos;s inflation. On
        Money Guy, the plan grows at Money Guy&apos;s published rate for the
        primary person&apos;s age today, compounded monthly. From the year they
        turn {moneyGuyLast.age}, it grows at {moneyGuyLast.rate}, also
        compounded monthly. {moneyGuyChange} On Your rates by age, the plan
        grows each year at the rate typed for the primary person&apos;s age that
        year. A rate applies until the next age typed, and the last one applies
        to every age after it. On both, each year&apos;s blended return is
        scaled so that a typical run compounds at the same rate.
      </p>
      <ClassCorrelationsText />
    </>
  );
}
