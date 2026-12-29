import { MethodologyTableHead } from "./methodology-table";
import { CLASS_FORECAST_SOURCE } from "@/lib/config/class-forecasts";
import {
  HISTORY_FIRST_YEAR,
  HISTORY_LAST_YEAR,
} from "@/lib/config/class-history";
import { returnSourceRows } from "@/lib/pure/simulation/return-source";
import { formatPercent } from "@/lib/utils/percent";

/** Methodology's asset class figures: market history and Vanguard's forecast, each above
 *  inflation, and Vanguard's as published. */
export function AssetClassFiguresText() {
  return (
    <>
      <h4 className="text-secondary mt-4 font-semibold">
        Asset class parameters
      </h4>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <MethodologyTableHead
            headers={[
              "Asset Class",
              "Market history: a year above inflation, compounded",
              "Yearly swing",
              "Vanguard: a year above inflation",
              "Vanguard as published, including 2.0% inflation",
              "Vanguard's name for it",
            ]}
          />
          <tbody className="divide-y">
            {returnSourceRows().map((row) => (
              <tr key={row.name}>
                <td className="py-1.5 pr-3">{row.name}</td>
                <td className="pr-3">
                  {formatPercent(row.history.compounded, 1)}
                </td>
                <td className="pr-3">
                  {formatPercent(row.history.volatility, 1)}
                </td>
                <td className="pr-3">{formatPercent(row.forecastAbove, 1)}</td>
                <td className="pr-3">
                  {formatPercent(row.forecast.compounded, 1)}
                </td>
                <td>{row.forecast.publishedAs}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-faint mt-1 text-xs">
        Market history is Ledgr&apos;s own calculation from public market data,{" "}
        {HISTORY_FIRST_YEAR} to {HISTORY_LAST_YEAR}: each class&apos;s
        compounded growth above US consumer prices. It is the default.
        Vanguard&apos;s 30-year forecasts, {CLASS_FORECAST_SOURCE.date}, are the
        other choice. They are lower for US stocks and higher for most other
        classes. Half of Vanguard&apos;s simulated futures did better, half
        worse. Vanguard publishes them including 2.0% inflation, and Ledgr takes
        that out first. Either way your plan&apos;s own inflation goes on top.
        Each Retirement Profile picks one under Returns, beside its Mix. Your
        values are in Simulation Assumptions on the Retirement page.
      </p>
    </>
  );
}
