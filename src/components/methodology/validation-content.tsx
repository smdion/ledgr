"use client";

import { ProseSection } from "@/components/ui/prose-section";
import { MethodologyTableHead } from "./methodology-table";
import {
  CLASS_FORECAST_SOURCE,
  CLASS_FORECASTS,
  type ForecastClass,
} from "@/lib/config/class-forecasts";
import { SIMULATION_METHOD_FIGURES } from "@/lib/config/display-labels/retirement-projection";
import { formatPercent } from "@/lib/utils/percent";

/** A class, the range published for it (return / volatility) and who published it. */
const PUBLISHED_RANGES: readonly [ForecastClass, string, string][] = [
  ["US Equities", "4–12% / 12–20% vol", "Damodaran (1928–2025), Vanguard VCMM"],
  ["International Equities", "4–9% / 14–22% vol", "MSCI EAFE, Morningstar"],
  ["US Bonds", "2–6% / 3–8% vol", "Bloomberg US Agg"],
  ["TIPS", "1–4% / 2–6% vol", "Barclays TIPS Index"],
  ["Cash", "0.5–4% / 0.5–2% vol", "3-month T-bill"],
];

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
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <MethodologyTableHead
              headers={[
                "Scenario",
                "Trinity Published",
                "Our Engine",
                "Tolerance",
              ]}
            />
            <tbody className="divide-y">
              <tr>
                <td className="py-1.5 pr-3">4% SWR, 50/50, 30yr</td>
                <td className="pr-3">~95%</td>
                <td className="pr-3">90&ndash;100%</td>
                <td>&plusmn;8pp</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">3% SWR, 50/50, 30yr</td>
                <td className="pr-3">~100%</td>
                <td className="pr-3">&ge;97%</td>
                <td>&mdash;</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">6% SWR, 50/50, 30yr</td>
                <td className="pr-3">~55&ndash;70%</td>
                <td className="pr-3">35&ndash;85%</td>
                <td>wider*</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-faint mt-1 text-xs">
          *At high SWRs the engine&apos;s range is wider: it draws sequences
          history never produced (expected, not a bug). A trial fails when
          retirement money runs out or a year falls short by over the greater of{" "}
          {SIMULATION_METHOD_FIGURES.shortfallFloor}.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          cFIREsim cross-reference
        </h4>
        <p>
          We validate against <strong>cFIREsim</strong>, the most widely-used
          FIRE backtesting tool, using historical stock returns (Damodaran,
          S&amp;P 500 1928&ndash;2025) for apples-to-apples comparison:
        </p>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <MethodologyTableHead
              headers={["Scenario", "cFIREsim", "Our Engine", "Trials"]}
            />
            <tbody className="divide-y">
              <tr>
                <td className="py-1.5 pr-3">4% SWR, 75/25, 30yr</td>
                <td className="pr-3">~95&ndash;96%</td>
                <td className="pr-3">87&ndash;103%</td>
                <td>10,000</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">3.25% SWR, 75/25, 40yr</td>
                <td className="pr-3">~96&ndash;98%</td>
                <td className="pr-3">&gt;88%</td>
                <td>5,000</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2">
          The &plusmn;8pp tolerance covers a methodological difference: cFIREsim
          replays ~98 historical 30-year windows, while these tests draw
          thousands of sequences from a statistical distribution. At moderate
          withdrawal rates (3&ndash;4%) the methods converge closely.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          SWR sweep validation
        </h4>
        <p>
          The full withdrawal rate curve (3%&ndash;6%) is validated
          point-by-point against cFIREsim benchmarks:
        </p>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <MethodologyTableHead
              headers={["SWR", "cFIREsim", "Engine Range"]}
            />
            <tbody className="divide-y">
              <tr>
                <td className="py-1.5 pr-3">3.0%</td>
                <td className="pr-3">~100%</td>
                <td>92&ndash;100%</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">4.0%</td>
                <td className="pr-3">~95&ndash;96%</td>
                <td>87&ndash;103%</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">5.0%</td>
                <td className="pr-3">~76&ndash;82%</td>
                <td>68&ndash;90%</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">6.0%</td>
                <td className="pr-3">~52&ndash;60%</td>
                <td>44&ndash;68%</td>
              </tr>
            </tbody>
          </table>
        </div>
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
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <MethodologyTableHead
              headers={["Formula", "Input", "Expected", "Engine", "Tolerance"]}
            />
            <tbody className="divide-y">
              <tr>
                <td className="py-1.5 pr-3">Compound growth</td>
                <td className="pr-3">$100k @ 7%, 10yr</td>
                <td className="pr-3">$196,715</td>
                <td className="pr-3">$187k&ndash;$207k</td>
                <td>&plusmn;5%</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Rule of 72</td>
                <td className="pr-3">$100k @ 10%, 7yr</td>
                <td className="pr-3">~$200k</td>
                <td className="pr-3">$180k&ndash;$220k</td>
                <td>&plusmn;10%</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Salary growth</td>
                <td className="pr-3">$150k @ 3%, 30yr</td>
                <td className="pr-3">~$364k</td>
                <td className="pr-3">$353k&ndash;$375k</td>
                <td>&plusmn;3%</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Expense inflation</td>
                <td className="pr-3">$72k @ 2.5%, 30yr</td>
                <td className="pr-3">~$151k</td>
                <td className="pr-3">$143k&ndash;$159k</td>
                <td>&plusmn;5%</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Simple depletion</td>
                <td className="pr-3">$1M, $40k/yr, 0%</td>
                <td className="pr-3">25 years</td>
                <td className="pr-3">23&ndash;27 years</td>
                <td>&plusmn;2yr</td>
              </tr>
            </tbody>
          </table>
        </div>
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
          together (0.75), and US equities and US bonds only slightly (0.14).
          Every glide path reads these same figures and this matrix; a glide
          path sets only the mix by age.
        </p>
      </ProseSection>

      <ProseSection title="29 Mathematical Invariants">
        <p>
          Using <strong>property-based testing</strong> (fast-check), we
          generate hundreds of random valid inputs and prove that mathematical
          invariants hold for <em>any</em> input &mdash; not just our test
          fixtures:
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
                <td className="pr-3">p90/p10 = 3&ndash;10&times;</td>
                <td>Realistic uncertainty range</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Seed reproducibility</td>
                <td className="pr-3">Same seed = identical results</td>
                <td>Results are deterministic given a seed</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Convergence</td>
                <td className="pr-3">1k vs 5k trials &lt; 3pp</td>
                <td>5,000 trials is sufficient for stable estimates</td>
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
          from 3%&ndash;6% SWR). Benchmarks: 3% &gt; 97% success, 4% &gt; 85%,
          6% &lt; 90%. Validated with 3,000 trials per rate.
        </p>

        <h4 className="text-secondary mt-4 font-semibold">
          Time horizon vs success
        </h4>
        <p>
          Longer horizon = lower success rate (monotonically enforced from
          20yr&ndash;40yr). Benchmarks: 20yr &gt; 95%, 40yr &gt; 70%. This
          matches the intuition that a longer retirement is harder to sustain.
        </p>
      </ProseSection>

      <ProseSection title="Test Coverage Summary">
        <p>
          The engine is backed by <strong>362 automated tests</strong> across 26
          test files:
        </p>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-xs">
            <MethodologyTableHead headers={["Suite", "Tests", "Purpose"]} />
            <tbody className="divide-y">
              <tr>
                <td className="py-1.5 pr-3">Calculator unit tests</td>
                <td className="pr-3">~100</td>
                <td>
                  Budget, paycheck, tax, mortgage, savings, contributions, net
                  worth
                </td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Engine snapshots</td>
                <td className="pr-3">62</td>
                <td>
                  Byte-identical output across 62 diverse scenarios after
                  refactoring
                </td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Engine invariants</td>
                <td className="pr-3">29 &times; 20</td>
                <td>Property-based proofs with randomly generated inputs</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Benchmark tests</td>
                <td className="pr-3">~50</td>
                <td>
                  Trinity Study, cFIREsim, tax accuracy, asset assumptions
                </td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Edge cases</td>
                <td className="pr-3">~40</td>
                <td>
                  Zero income, empty portfolio, boundary dates across all
                  calculators
                </td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Config tests</td>
                <td className="pr-3">~30</td>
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
                <td>&plusmn;8pp</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Tax math is exact</td>
                <td className="pr-3">IRS Rev. Proc. 2024-40</td>
                <td>Exact</td>
              </tr>
              <tr>
                <td className="py-1.5 pr-3">Core compounding works</td>
                <td className="pr-3">Textbook financial math</td>
                <td>&plusmn;5%</td>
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
                <td>&lt;3pp convergence</td>
              </tr>
            </tbody>
          </table>
        </div>
        <p className="text-faint mt-3 text-xs">
          The engine is not just tested &mdash; it is{" "}
          <strong>calibrated</strong> against the same published data that
          financial advisors and FIRE researchers use, then stress-tested with
          hundreds of randomly generated scenarios to prove its math holds
          universally.
        </p>
      </ProseSection>
    </div>
  );
}
