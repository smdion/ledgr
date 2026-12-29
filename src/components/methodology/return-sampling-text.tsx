import { ClassCorrelationsText } from "./class-correlations-text";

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
        By default a typical run compounds at the glide path&apos;s own median
        rate. When the Simulation is centred on the growth rate table, each
        year&apos;s blended return is scaled so that a typical run compounds at
        the table&apos;s rate, as the fixed-return plan does. On the Money Guy
        mix it is always scaled this way, to yearly rates based on Money
        Guy&apos;s. The fixed-return plan grows at the table. Until you type
        one, the table holds those same rates.
      </p>
      <ClassCorrelationsText />
    </>
  );
}
