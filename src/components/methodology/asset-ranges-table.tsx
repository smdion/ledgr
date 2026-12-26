/** Methodology → Validation's table of published asset-class ranges beside Vanguard's figures. */
import { MethodologyTableHead } from "./methodology-table";
import { CLASS_FORECASTS } from "@/lib/config/class-forecasts";
import { PUBLISHED_RANGES } from "@/lib/config/published-ranges";
import { formatPercent, roundedPercentPoints } from "@/lib/utils/percent";

type Span = { min: number; max: number };
const percentRange = ({ min, max }: Span) =>
  `${roundedPercentPoints(min, 2)}–${roundedPercentPoints(max, 2)}%`;
/** A class's published ranges as the table writes them: "4–12% / 12–20% vol". */
const rangesText = (range: Record<"return" | "volatility", Span>) =>
  `${percentRange(range.return)} / ${percentRange(range.volatility)} vol`;

export function AssetRangesTable() {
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
                {formatPercent(CLASS_FORECASTS[name].volatility, 1)} vol
              </td>
              <td>{range.sources}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
