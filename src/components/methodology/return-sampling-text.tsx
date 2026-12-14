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
        By default each year&apos;s blended return is then centred on your
        return table: a typical run compounds at the table&apos;s rate at that
        age, as the fixed-return plan does. The preset sets only how much
        returns swing. Choose &quot;Preset&apos;s&quot; under Returns to use the
        preset&apos;s own asset-class returns instead.
      </p>
    </>
  );
}
