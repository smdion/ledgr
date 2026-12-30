/**
 * cFIREsim Comparison Tests
 *
 * Compares our Monte Carlo engine output against cFIREsim historical
 * backtesting results using the same inputs.
 *
 * cFIREsim uses historical return sequences (1871-1968 start years, 98 cycles).
 * Our engine uses parametric log-normal MC with correlated multi-asset sampling.
 * Expect ±5-8pp divergence due to methodological differences.
 *
 * cFIREsim export: tests/benchmarks/cfiresim-export.csv
 *
 * The cases, their trials, results and the bounds each accepts live in
 * src/lib/config/validation-benchmarks.ts, which Methodology → Validation shows.
 */
import { describe, it } from "vitest";
import { calculateMonteCarlo } from "@/lib/pure/simulation/monte-carlo";
import {
  successRateCases,
  type SuccessRateCase,
} from "@/lib/config/validation-benchmarks";
import {
  benchmarkMCInput,
  benchmarkRunName,
  expectSuccessRate,
} from "./benchmark-helpers";

// ---------------------------------------------------------------------------
// cFIREsim ran: $712,425 starting, $90k spending, 75/25 allocation,
// 57-year horizon (age 38-95), with ~$86k/yr contributions for 16-21 years.
// Result: 100% success (98/98 cycles), all cycles end with huge surpluses.
//
// For apples-to-apples comparison, we test retirement-only scenarios
// (no accumulation) at various portfolio sizes and SWR rates.
// ---------------------------------------------------------------------------

const named = (cases: readonly SuccessRateCase[]) =>
  cases.map((c) => [benchmarkRunName(c), c] as const);

function check(_name: string, c: SuccessRateCase) {
  expectSuccessRate(calculateMonteCarlo(benchmarkMCInput(c)).successRate, c);
}

describe("cFIREsim apples-to-apples comparison", { timeout: 300_000 }, () => {
  // Historical returns (11.85% stocks, 1928-2025; 5.5% bonds), a stand-in
  // for cFIREsim's data. The 40-year case is an invented early retiree.
  it.each(named(successRateCases("cfiresim")))("%s", check);

  // The curve at 75/25 over 30 years, drawn by a split waterfall.
  it.each(named(successRateCases("sweep")))("sweep: %s", check);

  // The shipped classes and glide path at 1.0x their figures: any gap from
  // the historical sweep comes from the mix, not an added bias.
  it.each(named(successRateCases("shipped")))("Default preset: %s", check);
});
