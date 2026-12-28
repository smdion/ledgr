/** Methodology → Validation's benchmark tables, drawn from the cases the
 *  benchmark tests run (lib/config/validation-benchmarks.ts). */
import { MethodologyTableHead } from "./methodology-table";
import {
  FINANCIAL_MATH_CASES,
  type AcceptedRange,
  type SuccessRateCase,
} from "@/lib/config/validation-benchmarks";
import { formatUsd } from "@/lib/utils/currency";
import { formatNumber } from "@/lib/utils/format";
import { formatPercent, formatTrimmedPercent } from "@/lib/utils/percent";

const LIMIT_SIGNS = [
  ["above", ">"],
  ["atLeast", "≥"],
  ["below", "<"],
  ["atMost", "≤"],
] as const;

/** A test's bounds as the page states them: "> 82%, ≤ 100%". */
export function rangeText(
  range: AcceptedRange,
  show: (value: number) => string,
) {
  return LIMIT_SIGNS.flatMap(([limit, sign]) => {
    const value = range[limit];
    return value === undefined ? [] : [`${sign} ${show(value)}`];
  }).join(", ");
}

/** A success-rate case's scenario: "4% SWR, 50/50, 30yr". */
function scenarioText(c: SuccessRateCase) {
  const mix =
    c.returns.kind === "historical"
      ? `${c.returns.stockShare * 100}/${100 - c.returns.stockShare * 100}`
      : "default glide path";
  const start = c.start
    ? `, ${formatUsd(c.start.balance, 0)} from age ${c.start.age}`
    : "";
  return `${formatTrimmedPercent(c.withdrawalRate)} SWR, ${mix}, ${c.years}yr${start}`;
}

/** One row per case: scenario, the published rate, what the test accepts, trials. */
export function SuccessRateTable({
  cases,
  publishedHeader,
}: {
  cases: readonly SuccessRateCase[];
  publishedHeader: string | null;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <MethodologyTableHead
          headers={[
            "Scenario",
            ...(publishedHeader ? [publishedHeader] : []),
            "Test accepts",
            "Trials",
          ]}
        />
        <tbody className="divide-y">
          {cases.map((c) => (
            <tr key={c.id}>
              <td className="py-1.5 pr-3">{scenarioText(c)}</td>
              {publishedHeader && (
                <td className="pr-3">{c.published ?? "—"}</td>
              )}
              <td className="pr-3">{rangeText(c.accepts, formatPercent)}</td>
              <td>{formatNumber(c.trials)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Each case's bounds at its point: "3%: > 97%; 4%: > 85%". */
export function sensitivityText(
  cases: readonly SuccessRateCase[],
  point: (c: SuccessRateCase) => string,
) {
  return cases
    .map((c) => `${point(c)}: ${rangeText(c.accepts, formatPercent)}`)
    .join("; ");
}

/** The formula cases: each formula's answer and the engine figures its test accepts. */
export function FinancialMathTable() {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-xs">
        <MethodologyTableHead
          headers={["Formula", "Input", "Expected", "Test accepts"]}
        />
        <tbody className="divide-y">
          {FINANCIAL_MATH_CASES.map((c) => {
            const show =
              c.unit === "age"
                ? (age: number) => `age ${age}`
                : (dollars: number) => formatUsd(dollars, 0);
            return (
              <tr key={c.id}>
                <td className="py-1.5 pr-3">{c.label}</td>
                <td className="pr-3">{c.input}</td>
                <td className="pr-3">{show(c.expected)}</td>
                <td>{rangeText(c.accepts, show)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
