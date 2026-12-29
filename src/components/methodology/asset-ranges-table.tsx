/** Methodology → Validation's table of published asset-class ranges beside Vanguard's figures,
 *  and the note on the market-history figures outside them (published-range-misses.ts). */
import { MethodologyTableHead } from "./methodology-table";
import {
  CLASS_FORECASTS,
  FORECAST_INFLATION,
} from "@/lib/config/class-forecasts";
import { CLASS_HISTORY } from "@/lib/config/class-history";
import { PUBLISHED_RANGES } from "@/lib/config/published-ranges";
import {
  publishedRangeMisses,
  type RangeMiss,
} from "@/lib/pure/simulation/published-range-misses";
import { formatList } from "@/lib/utils/format-list";
import { formatPercent, roundedPercentPoints } from "@/lib/utils/percent";

type Span = { min: number; max: number };
const percentRange = ({ min, max }: Span) =>
  `${roundedPercentPoints(min, 2)}–${roundedPercentPoints(max, 2)}%`;
/** A class's published ranges as the table writes them: "4–12% / 12–20% swing". */
const rangesText = (range: Record<"return" | "volatility", Span>) =>
  `${percentRange(range.return)} / ${percentRange(range.volatility)} swing`;

/** The table, then the note on any market-history figure outside its range. */
export function AssetRangesTable() {
  return (
    <>
      <RangesTable />
      <MarketHistoryRangeNotes />
    </>
  );
}

function RangesTable() {
  return (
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
          {PUBLISHED_RANGES.map(({ assetClass: name, ...range }) => (
            <tr key={name}>
              <td className="py-1.5 pr-3">{name}</td>
              <td className="pr-3">{rangesText(range)}</td>
              <td className="pr-3">
                {formatPercent(CLASS_FORECASTS[name].compounded, 1)} /{" "}
                {formatPercent(CLASS_FORECASTS[name].volatility, 1)} swing
              </td>
              <td>{range.sources}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const MISS_KINDS = [
  ["return", "above"],
  ["return", "below"],
  ["volatility", "above"],
  ["volatility", "below"],
] as const;

/** One sentence per figure and side, such as "Ledgr's market-history swing for US Bonds
 *  (8.8%) and Cash (2.5%) is above the published range." A return is shown inflation included. */
function missSentences(misses: readonly RangeMiss[]) {
  return MISS_KINDS.flatMap(([figure, side]) => {
    const named = misses
      .filter((miss) => miss.figure === figure && miss.side === side)
      .map((miss) => `${miss.assetClass} (${formatPercent(miss.value, 1)})`);
    return named.length === 0
      ? []
      : [
          `Ledgr's market-history ${figure === "volatility" ? "swing" : figure} for ${formatList(named)} is ${side} the published range.`,
        ];
  });
}

/** The market history grows above inflation; the ranges include the forecasts' inflation. */
const HISTORY_NOTES = missSentences(
  publishedRangeMisses(CLASS_HISTORY, FORECAST_INFLATION),
);

/** The market-history figures outside their published ranges; nothing when none is. */
function MarketHistoryRangeNotes() {
  return HISTORY_NOTES.map((note) => (
    <p key={note} className="mt-2">
      {note}
    </p>
  ));
}
