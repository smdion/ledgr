"use client";

/**
 * Roth conversion explorer over `computeRothConversionWhatIf`: "Optimize" (optimizeRothBracketTarget's
 * after-tax value search) or a target rate from a start year, shown before/after with break-even year
 * and a per-year table. User-set values are "adjusted", never "overridden".
 */
import { useState, type ReactNode } from "react";
import type { RouterInputs } from "@/lib/trpc";
import { trpc } from "@/lib/trpc";
import { formatCurrency, formatPercent } from "@/lib/utils/format";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ASSUMED_TERMINAL_GAIN_RATE,
  ASSUMED_TERMINAL_RATE,
} from "@/lib/pure/retirement/after-tax-value";

type Selection = Partial<
  Pick<RouterInputs["projection"]["computeRothConversionWhatIf"], "selection">
>;

type RothExplorerProps = {
  selection: Selection;
  /** The profile's Roth conversions switch: off, the ceiling moves draws only and a schedule adds none. */
  conversionsOn: boolean;
};

export function RothExplorer({ selection, conversionsOn }: RothExplorerProps) {
  const [targetPercent, setTargetPercent] = useState(22);
  const [startYear, setStartYear] = useState<number | "">("");

  const optimize = trpc.projection.computeRothConversionWhatIf.useQuery(
    { ...selection, mode: "optimize" as const },
    { placeholderData: (prev) => prev },
  );
  const optResult =
    optimize.data?.mode === "optimize" ? optimize.data.result : null;
  const recommended = optResult?.recommendedTarget ?? null;
  const current = optResult?.currentTarget ?? null;
  const candidates = optResult?.candidates ?? [];

  // Explicit-schedule run only fires once a start year is chosen.
  const explicit = trpc.projection.computeRothConversionWhatIf.useQuery(
    startYear === ""
      ? { ...selection, mode: "optimize" as const } // inert placeholder; disabled below
      : {
          ...selection,
          mode: "explicit" as const,
          conversionTargets: [
            { year: Number(startYear), targetRate: targetPercent / 100 },
          ],
        },
    { enabled: startYear !== "", placeholderData: (prev) => prev },
  );
  const exp = explicit.data?.mode === "explicit" ? explicit.data.result : null;

  return (
    <div className="space-y-4">
      {/* Optimize */}
      <div className="bg-surface-sunken/40 rounded border p-3 text-xs">
        <p className="text-muted">
          Ledgr tries each tax bracket as your Bracket Ceiling and measures the
          after-tax value it leaves, in today&apos;s dollars.
          {conversionsOn && " Roth conversions move with it."}
        </p>
        {optimize.isLoading ? (
          <Skeleton className="mt-2 h-5 w-64" />
        ) : (
          <BestCeiling
            recommended={recommended}
            current={current}
            allDeplete={candidates[0]?.depleted === true}
          />
        )}

        {candidates.length > 0 && (
          <div className="mt-3 overflow-x-auto">
            <ScoreNote />
            <table className="w-full border-collapse text-right text-xs tabular-nums">
              <thead>
                <tr className="border-strong text-muted border-b-2 text-[11px]">
                  <th className="px-2 py-1.5 text-left">Ceiling</th>
                  <th className="px-2 py-1.5">Lifetime tax</th>
                  <th className="px-2 py-1.5">Traditional left</th>
                  <th className="px-2 py-1.5">After-tax value</th>
                  <th className="px-2 py-1.5 text-left"></th>
                </tr>
              </thead>
              <tbody>
                {candidates.map((c, i) => {
                  const isRecommended =
                    recommended != null && c.target === recommended;
                  const isCurrent = current != null && c.target === current;
                  return (
                    <tr
                      key={c.target}
                      className={`border-subtle border-b ${
                        isRecommended ? "bg-emerald-50 font-medium" : ""
                      }`}
                    >
                      <td className="px-2 py-1 text-left">
                        {formatPercent(c.target, 0)}
                      </td>
                      <td className="px-2 py-1">
                        {formatCurrency(c.lifetimeTax)}
                      </td>
                      <td className="px-2 py-1">
                        {formatCurrency(c.traditionalEnd)}
                      </td>
                      <td className="px-2 py-1">
                        {formatCurrency(c.afterTaxValue)}
                      </td>
                      <td className="px-2 py-1 text-left">
                        <span className="flex flex-wrap gap-1">
                          {i === 0 && !c.depleted && (
                            <Tag className="bg-emerald-100 text-emerald-800">
                              best
                            </Tag>
                          )}
                          {isCurrent && (
                            <Tag className="bg-slate-100 text-slate-700">
                              your setting
                            </Tag>
                          )}
                          {c.depleted && (
                            <Tag className="bg-red-100 text-red-800">
                              depletes
                            </Tag>
                          )}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Explicit schedule */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-faint">Convert up to this marginal rate</span>
            <span className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={40}
                step={1}
                value={targetPercent}
                onChange={(e) => setTargetPercent(Number(e.target.value))}
              />
              <span className="w-10 tabular-nums">{targetPercent}%</span>
            </span>
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-faint">Starting in year</span>
            <input
              type="number"
              placeholder="e.g. 2035"
              value={startYear}
              onChange={(e) =>
                setStartYear(
                  e.target.value === "" ? "" : Number(e.target.value),
                )
              }
              className="w-24 rounded border px-2 py-1"
            />
          </label>
        </div>

        {!conversionsOn && (
          <p className="text-muted text-xs">
            Roth conversions are off on this profile, so this schedule adds
            none. Turn them on in Profiles → Retirement.
          </p>
        )}
        {startYear === "" ? (
          <p className="text-muted text-xs">
            From this year on, convert up to this bracket. Earlier years keep
            your profile&apos;s conversions.
          </p>
        ) : explicit.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : exp ? (
          <>
            <div className="flex flex-wrap gap-4 text-xs">
              <Stat
                label="Lifetime tax — with conversions"
                value={formatCurrency(exp.lifetimeTaxWith)}
              />
              <Stat
                label="Lifetime tax — without"
                value={formatCurrency(exp.lifetimeTaxWithout)}
              />
              <Stat
                label="Break-even year"
                value={exp.breakEvenYear ? String(exp.breakEvenYear) : "—"}
              />
            </div>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-right text-xs tabular-nums">
                <thead>
                  <tr className="border-strong text-muted border-b-2 text-[11px]">
                    <th className="px-2 py-1.5 text-left">Year</th>
                    <th className="px-2 py-1.5">Converted</th>
                    <th className="px-2 py-1.5">Tax now</th>
                    <th className="px-2 py-1.5">
                      Required withdrawal (RMD) reduction
                    </th>
                    <th className="px-2 py-1.5">Medicare surcharge Δ</th>
                  </tr>
                </thead>
                <tbody>
                  {exp.perYear
                    .filter(
                      (y) =>
                        y.conversionAmount > 0 ||
                        y.rmdReduction !== 0 ||
                        y.irmaaWith !== y.irmaaOff,
                    )
                    .map((y) => (
                      <tr key={y.year}>
                        <td className="px-2 py-1 text-left">{y.year}</td>
                        <td className="px-2 py-1">
                          {formatCurrency(y.conversionAmount)}
                        </td>
                        <td className="px-2 py-1">
                          {formatCurrency(y.conversionTaxNow)}
                        </td>
                        <td className="px-2 py-1 text-green-700">
                          {y.rmdReduction > 0
                            ? formatCurrency(y.rmdReduction)
                            : "—"}
                        </td>
                        <td className="px-2 py-1">
                          {formatCurrency(y.irmaaWith - y.irmaaOff)}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </>
        ) : (
          <p className="text-muted text-xs">
            No projection available for this schedule.
          </p>
        )}
      </div>
    </div>
  );
}

/** How the candidates are scored, with the terminal rates the score applies. */
function ScoreNote() {
  return (
    <p className="text-faint mb-1 text-[11px]">
      Every marginal bracket rate, scored on spending in retirement plus the
      money left after tax (Traditional at{" "}
      {formatPercent(ASSUMED_TERMINAL_RATE, 0)}, brokerage gains at{" "}
      {formatPercent(ASSUMED_TERMINAL_GAIN_RATE, 0)}), in today&apos;s dollars.
      The money left is valued as if sold, so an heir&apos;s step-up in basis
      isn&apos;t counted. Ranked best first.
    </p>
  );
}

/** The search's answer: the bracket leaving the most after-tax value, or why none is recommended. */
function BestCeiling({
  recommended,
  current,
  allDeplete,
}: {
  recommended: number | null;
  current: number | null;
  allDeplete: boolean;
}) {
  if (recommended != null)
    return (
      <p className="mt-1">
        Most after-tax value:{" "}
        <span className="font-semibold">
          Bracket Ceiling at {formatPercent(recommended, 0)}
        </span>
        {current != null && (
          <span className="text-muted">
            {" "}
            (yours is {formatPercent(current, 0)})
          </span>
        )}
      </p>
    );
  return (
    <p className="text-muted mt-1">
      {allDeplete
        ? "Every bracket below runs out of money before the plan ends, so none is recommended."
        : current != null
          ? `Your Bracket Ceiling at ${formatPercent(current, 0)} already scores best of the brackets below.`
          : "Your profile has no Bracket Ceiling set."}
    </p>
  );
}

function Tag({
  children,
  className,
}: {
  children: ReactNode;
  className: string;
}) {
  return (
    <span
      className={`rounded px-1 py-0.5 text-[10px] font-medium ${className}`}
    >
      {children}
    </span>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-surface-primary rounded border px-3 py-2">
      <div className="text-faint text-[10px] tracking-wide uppercase">
        {label}
      </div>
      <div className="text-primary font-semibold tabular-nums">{value}</div>
    </div>
  );
}
