"use client";

import { ProseSection } from "@/components/ui/prose-section";
import { MethodologyTableHead } from "./methodology-table";
import {
  CLASS_FORECAST_SOURCE,
  CLASS_FORECASTS,
  type ForecastClass,
} from "@/lib/config/class-forecasts";
import { SIMULATION_METHOD_FIGURES } from "@/lib/config/display-labels/simulation-method-figures";
import {
  SIMULATION_STATISTICS,
  successRateCases,
} from "@/lib/config/validation-benchmarks";
import { formatNumber } from "@/lib/utils/format";
import {
  formatPercent,
  formatPoints,
  formatTrimmedPercent,
} from "@/lib/utils/percent";
import {
  FinancialMathTable,
  rangeText,
  sensitivityText,
  SuccessRateTable,
} from "./validation-tables";

/** A class, the range published for it (return / volatility) and who published it. */
const PUBLISHED_RANGES: readonly [ForecastClass, string, string][] = [
  ["US Equities", "4–12% / 12–20% vol", "Damodaran (1928–2025), Vanguard VCMM"],
  ["International Equities", "4–9% / 14–22% vol", "MSCI EAFE, Morningstar"],
  ["US Bonds", "2–6% / 3–8% vol", "Bloomberg US Agg"],
  ["TIPS", "1–4% / 2–6% vol", "Barclays TIPS Index"],
  ["Cash", "0.5–4% / 0.5–2% vol", "3-month T-bill"],
];

const { spread, convergence } = SIMULATION_STATISTICS;
const sensitivityRates = successRateCases("sensitivityRate");
const sensitivityYears = successRateCases("sensitivityYears");
/** The convergence check's bound on the success-rate gap: "< 3.0 pts". */
const CONVERGENCE_GAP = rangeText(convergence.gap, formatPoints);

export function ValidationContent() {
  return (
    <div className="space-y-6">
      <p className="text-muted text-sm">
        Why we&apos;re confident the retirement engine produces trustworthy
        projections &mdash; backed by published research, IRS tax law,
        mathematical invariants, and statistical validation.
      </p>

      <ProseSection title="Validated Against Published Research" defaultOpen>
        <h4 className="text-secondary font-semibold">
          Trinity Study (Cooley et al. 1998)
        </h4>
        <p>
          The Trinity Study established the &ldquo;4% rule&rdquo; &mdash; the
          finding that a 4% initial withdrawal rate, adjusted for inflation,
          survived 30 years in roughly 95% of historical periods. Our engine
          reproduces these results:
        </p>
        <SuccessRateTable
          cases={successRateCases("trinity")}
          publishedHeader="Published"
        />
        <p className="text-faint mt-1 text-xs">
          At high withdrawal rates the test accepts a wider range: the engine
          draws sequences history never produced (expected, not a bug). A trial
          fails when retirement money runs out or a year falls short by over the
          greater of {SIMULATION_METHOD_FIGURES.shortfallFloor}.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          cFIREsim cross-reference
        </h4>
        <p>
          We validate against <strong>cFIREsim</strong>, the most widely-used
          FIRE backtesting tool, using historical stock returns (Damodaran,
          S&amp;P 500 1928&ndash;2025) for apples-to-apples comparison:
        </p>
        <SuccessRateTable
          cases={successRateCases("cfiresim")}
          publishedHeader="cFIREsim"
        />
        <p className="mt-2">
          The test bounds leave room for a difference in method: cFIREsim
          replays ~98 historical 30-year windows, while these tests draw
          thousands of sequences from a statistical distribution. At moderate
          withdrawal rates (3&ndash;4%) the methods converge closely.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          SWR sweep validation
        </h4>
        <p>
          The withdrawal rate curve is checked point by point against cFIREsim
          benchmarks:
        </p>
        <SuccessRateTable
          cases={successRateCases("sweep")}
          publishedHeader="cFIREsim"
        />
        <p className="mt-2">
          The same curve on Ledgr&apos;s own return figures and default glide
          path, with no adjustment:
        </p>
        <SuccessRateTable
          cases={successRateCases("shipped")}
          publishedHeader={null}
        />
      </ProseSection>

      <ProseSection title="Validated Against IRS Tax Law">
        <p>
          The 2025 brackets are checked against{" "}
          <strong>IRS Rev. Proc. 2024-40</strong>, and the 2025 standard
          deduction against <strong>Public Law 119-21 § 70102</strong>.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          Federal bracket math
        </h4>
        <p>
          Every bracket boundary, rate, and the standard deduction ($31,500 MFJ)
          are validated line by line. Example: $200k gross income in 2025, no
          other deductions, MFJ filing:
        </p>
        <ul className="list-disc space-y-1 pl-5 text-xs">
          <li>Taxable = $200,000 &minus; $31,500 = $168,500</li>
          <li>$0&ndash;$23,850 @ 10% = $2,385</li>
          <li>$23,850&ndash;$96,950 @ 12% = $8,772</li>
          <li>$96,950&ndash;$168,500 @ 22% = $15,741</li>
          <li>
            <strong>Total = $26,898</strong> &mdash; engine: exact match
          </li>
        </ul>

        <h4 className="text-secondary mt-4 font-semibold">FICA</h4>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            <strong>Social Security:</strong> 6.2% up to $176,100 wage base
            &mdash; exact match
          </li>
          <li>
            <strong>Medicare:</strong> 1.45% on all wages + 0.9% surtax above
            $200k &mdash; exact match
          </li>
        </ul>

        <h4 className="text-secondary mt-4 font-semibold">
          RMD factors (SECURE 2.0)
        </h4>
        <p>
          Required Minimum Distribution factors from the IRS Uniform Lifetime
          Table are encoded and verified: Age 72 = 27.4, monotonically declining
          to Age 100 = 6.4. The engine computes RMD = prior year traditional
          balance &divide; factor, validated within 5% or $50.
        </p>
      </ProseSection>

      <ProseSection title="Validated Against Financial Math">
        <p>
          Before any tax or allocation complexity, the core engine is verified
          against hand-calculable formulas:
        </p>
        <FinancialMathTable />
      </ProseSection>

      <ProseSection title="Institutional Asset Assumptions">
        <p>
          Vanguard&apos;s 30-year forecasts, {CLASS_FORECAST_SOURCE.date},
          compounded, inflation included. Each is in the published range:
        </p>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <MethodologyTableHead
              headers={[
                "Asset Class",
                "Published Range",
                "Vanguard's value",
                "Range Sources",
              ]}
            />
            <tbody className="divide-y">
              {PUBLISHED_RANGES.map(([name, range, sources]) => (
                <tr key={name}>
                  <td className="py-1.5 pr-3">{name}</td>
                  <td className="pr-3">{range}</td>
                  <td className="pr-3">
                    {formatPercent(CLASS_FORECASTS[name].compounded, 1)} /{" "}
                    {formatPercent(CLASS_FORECASTS[name].volatility, 1)} vol
                  </td>
                  <td>{sources}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2">
          The correlation matrix passes <strong>Cholesky decomposition</strong>{" "}
          (positive semi-definite). US and international equities move mostly
          together (0.67), and US equities and US bonds only slightly (0.14).
          Every glide path reads these same figures and this matrix; a glide
          path sets only the mix by age.
        </p>
      </ProseSection>

      <ProseSection title="Mathematical Invariants">
        <p>
          Using <strong>property-based testing</strong> (fast-check), we
          generate random valid inputs and prove that mathematical invariants
          hold for <em>any</em> input &mdash; not just our test fixtures:
        </p>

        <h4 className="text-secondary mt-2 font-semibold">Balance integrity</h4>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            No account balance (by tax bucket or individual account) ever goes
            negative
          </li>
          <li>
            Year-end balance = sum of all tax-bucket balances (within rounding)
          </li>
          <li>Individual account balances sum to category total (within $1)</li>
        </ul>

        <h4 className="text-secondary mt-4 font-semibold">Phase ordering</h4>
        <ul className="list-disc space-y-1 pl-5">
          <li>
            Accumulation years always precede decumulation &mdash; no phase
            reversals
          </li>
          <li>Social Security income = $0 before claiming age</li>
        </ul>

        <h4 className="text-secondary mt-4 font-semibold">
          Contribution &amp; withdrawal limits
        </h4>
        <ul className="list-disc space-y-1 pl-5">
          <li>Per-account contributions never exceed IRS limits</li>
          <li>Total withdrawals never exceed total balances</li>
          <li>RMDs enforced when balance is sufficient</li>
          <li>HSA employee + employer match &le; household annual max</li>
        </ul>

        <h4 className="text-secondary mt-4 font-semibold">Tax bounds</h4>
        <ul className="list-disc space-y-1 pl-5">
          <li>0 &le; tax paid &le; total withdrawal</li>
          <li>Taxable Social Security: 0&ndash;85% of SS income (IRS cap)</li>
          <li>
            Long-term capital gains rate always in &#123;0%, 15%, 20%&#125;
          </li>
          <li>Roth conversion tax cost &le; 50% of conversion amount</li>
        </ul>

        <h4 className="text-secondary mt-4 font-semibold">
          Determinism &amp; immutability
        </h4>
        <ul className="list-disc space-y-1 pl-5">
          <li>Same input always produces identical output</li>
          <li>Engine never mutates its input object</li>
        </ul>
      </ProseSection>

      <ProseSection title="Simulation Statistical Validity">
        <p>
          The simulation infrastructure itself is validated for correct
          statistical behavior:
        </p>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <MethodologyTableHead
              headers={["Property", "Assertion", "Why It Matters"]}
            />
            <tbody className="divide-y">
              <tr>
                <td className="py-1.5 pr-3">Right skew</td>
                <td className="pr-3">Mean &gt; Median</td>
                <td>Confirms log-normal distribution (wealth compounds)</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Percentile ordering</td>
                <td className="pr-3">p5 &lt; p10 &lt; ... &lt; p95</td>
                <td>Distribution is well-formed at every simulated year</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Spread factor</td>
                <td className="pr-3">
                  p90/p10 {rangeText(spread, (ratio) => `${ratio}×`)}
                </td>
                <td>Realistic uncertainty range</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Seed reproducibility</td>
                <td className="pr-3">Same seed = identical results</td>
                <td>Results are deterministic given a seed</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Convergence</td>
                <td className="pr-3">
                  {formatNumber(convergence.fewer)} vs{" "}
                  {formatNumber(convergence.more)} trials: {CONVERGENCE_GAP}
                </td>
                <td>
                  Results settle as trials grow;{" "}
                  {SIMULATION_METHOD_FIGURES.trials} is the default
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </ProseSection>

      <ProseSection title="Sensitivity Curves">
        <p>
          The engine produces expected monotonic relationships that match
          academic literature. If it ever produced a non-monotonic curve, it
          would indicate a bug.
        </p>

        <h4 className="text-secondary mt-2 font-semibold">
          Withdrawal rate vs success
        </h4>
        <p>
          Higher withdrawal rate = lower success rate (monotonically enforced
          from 3%&ndash;6% SWR). Benchmarks:{" "}
          {sensitivityText(sensitivityRates, (c) =>
            formatTrimmedPercent(c.withdrawalRate),
          )}
          . Validated with {formatNumber(sensitivityRates[0]!.trials)} trials
          per rate.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          Time horizon vs success
        </h4>
        <p>
          Longer horizon = lower success rate (monotonically enforced from
          20yr&ndash;40yr). Benchmarks:{" "}
          {sensitivityText(sensitivityYears, (c) => `${c.years}yr`)}. This
          matches the intuition that a longer retirement is harder to sustain.
        </p>
      </ProseSection>

      <ProseSection title="Test Coverage Summary">
        <p>The engine is backed by automated tests. These suites check it:</p>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <MethodologyTableHead headers={["Suite", "Purpose"]} />
            <tbody className="divide-y">
              <tr>
                <td className="py-1.5 pr-3">Calculator unit tests</td>
                <td>
                  Budget, paycheck, tax, mortgage, savings, contributions, net
                  worth
                </td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Engine snapshots</td>
                <td>Byte-identical output across varied scenarios</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Engine invariants</td>
                <td>Property-based proofs with randomly generated inputs</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Benchmark tests</td>
                <td>
                  Trinity Study, cFIREsim, tax accuracy, asset assumptions
                </td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Edge cases</td>
                <td>
                  Zero income, empty portfolio, boundary dates across all
                  calculators
                </td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Config tests</td>
                <td>Account type configuration completeness</td>
              </tr>
            </tbody>
          </table>
        </div>

        <h4 className="text-secondary mt-4 font-semibold">Evidence layers</h4>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <MethodologyTableHead
              headers={["What It Proves", "Source", "Precision"]}
            />
            <tbody className="divide-y">
              <tr>
                <td className="py-1.5 pr-3">Success rates match research</td>
                <td className="pr-3">Trinity Study, cFIREsim</td>
                <td>Each case&apos;s test bounds, above</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Tax math is exact</td>
                <td className="pr-3">IRS Rev. Proc. 2024-40</td>
                <td>Exact</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Core compounding works</td>
                <td className="pr-3">Textbook financial math</td>
                <td>Each formula&apos;s test bounds, above</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Inputs are reasonable</td>
                <td className="pr-3">Vanguard, Morningstar, Damodaran</td>
                <td>Within published range</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">No impossible states</td>
                <td className="pr-3">Invariants (random inputs)</td>
                <td>Within rounding</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Simulation is sound</td>
                <td className="pr-3">Distribution theory</td>
                <td>Convergence {CONVERGENCE_GAP}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-faint mt-3 text-xs">
          The engine is not just tested &mdash; it is{" "}
          <strong>calibrated</strong> against the same published data that
          financial advisors and FIRE researchers use, then stress-tested with
          randomly generated scenarios to prove its math holds universally.
        </p>
      </ProseSection>
    </div>
  );
}
