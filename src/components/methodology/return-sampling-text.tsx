/** How the Simulation draws a year's return, and what it centres on. */
export function ReturnSamplingText() {
  return (
    <>
      <p>
        Annual returns are sampled from a multivariate log-normal distribution.
        Each asset class has a compounded return and a volatility. The draws use
        the yearly average that compounds at that return. Returns are correlated
        using Cholesky decomposition of the asset class correlation matrix —
        this ensures that when US equities drop, international equities tend to
        drop too, while bonds may rise, matching real-world behavior.
      </p>
      <p>
        By default a typical run compounds at the glide path&apos;s own median
        rate. When the Simulation is centred on the growth rate table, each
        year&apos;s blended return is scaled so that a typical run compounds at
        the table&apos;s rate, as the fixed-return plan does. On the Money Guy
        mix it is always scaled this way, to Money Guy&apos;s own yearly rates.
        The fixed-return plan always grows at the table.
      </p>
    </>
  );
}
