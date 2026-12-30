/** The rate selects' entries (Roth conversion rate, Bracket Ceiling, RMD smoothing's ceiling). A saved
 *  rate always shows as itself: one outside the list gets its own entry. */
import type { BracketIncomeTops } from "@/lib/pure/retirement/bracket-income-tops";
import { compactCurrency, formatPercent } from "@/lib/utils/format";

/** The select's value for a saved rate: the rate as a number string, or "" (none saved). */
export const savedRateValue = (saved: string | null | undefined) =>
  saved == null ? "" : String(Number(saved));

const CEILING_RATES = [0.1, 0.12, 0.22, 0.24, 0.32];

const sameAsCeiling = (ceiling: number) =>
  `Same as Bracket Ceiling (${formatPercent(ceiling, 0)})`;

function SavedRateOptions({
  saved,
  rates,
  label,
}: {
  saved: number | null;
  rates: readonly number[];
  label: (rate: number) => string;
}) {
  return (
    <>
      {saved !== null && !rates.includes(saved) && (
        <option value={String(saved)}>{label(saved)}</option>
      )}
      {rates.map((r) => (
        <option key={r} value={String(r)}>
          {label(r)}
        </option>
      ))}
    </>
  );
}

/** The conversion rate's entries: "Off (rate 0)" for a saved 0; with none saved, a placeholder
 *  names the ceiling the conversion falls back to. */
export function ConversionRateOptions({
  saved,
  ceiling,
}: {
  saved: string | null | undefined;
  ceiling: number;
}) {
  const rate = saved == null ? null : Number(saved);
  return (
    <>
      {rate === null && (
        <option value="" disabled>
          {sameAsCeiling(ceiling)}
        </option>
      )}
      <SavedRateOptions
        saved={rate}
        rates={[0.1, 0.12, 0.22, 0.24]}
        label={(r) => (r === 0 ? "Off (rate 0)" : formatPercent(r, 0))}
      />
    </>
  );
}

/** RMD smoothing's ceiling entries: the first saves no rate, so smoothing follows the Bracket
 *  Ceiling. */
export function SmoothingCeilingOptions({
  saved,
  ceiling,
}: {
  saved: string | null | undefined;
  ceiling: number;
}) {
  return (
    <>
      <option value="">{sameAsCeiling(ceiling)}</option>
      <SavedRateOptions
        saved={saved == null ? null : Number(saved)}
        rates={CEILING_RATES}
        label={(r) => `Up to ${formatPercent(r, 0)}`}
      />
    </>
  );
}

/** The Bracket Ceiling's entries; `incomeTops` adds the income each bracket ends at. */
export function CeilingOptions({
  saved,
  incomeTops,
}: {
  saved: number;
  incomeTops?: BracketIncomeTops | null | undefined;
}) {
  return (
    <SavedRateOptions
      saved={saved}
      rates={CEILING_RATES}
      label={(r) => {
        const top = incomeTops?.tops.find(({ rate }) => rate === r);
        return top
          ? `${formatPercent(r, 0)} (~${compactCurrency(top.income)} in ${incomeTops!.year})`
          : formatPercent(r, 0);
      }}
    />
  );
}
