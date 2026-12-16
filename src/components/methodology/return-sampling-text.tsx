/** How the Simulation draws a year's return, and what it centres on. */
export function ReturnSamplingText() {
  return (
    <>
      <p>
        Annual returns are sampled from a multivariate log-normal distribution.
        Each asset class has a calibrated mean return and standard deviation.
        Returns are correlated using Cholesky decomposition of the asset class
        correlation matrix — this ensures that when US equities drop,
        international equities tend to drop too, while bonds may rise, matching
        real-world behavior.
      </p>
      <p>
        On Fixed rates, the default growth, each year&apos;s blended return is
        then centred on the growth rate table: a typical run compounds at the
        table&apos;s rate at that age, as the fixed-return plan does. The glide
        path sets only how much returns swing. A profile that grows &quot;From
        your glide path&quot; draws from the asset classes&apos; own returns
        instead, and its fixed-return plan compounds at their median rate.
      </p>
    </>
  );
}
