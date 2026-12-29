import type {
  AssetClassOverride,
  SimulationInputs,
} from "./mc-simulation-types";
import { DraftPercentInput } from "./draft-percent-input";
import { formatPercent } from "@/lib/utils/format";
import { CLASS_TABLE_HEADERS } from "@/lib/config/display-labels/simulation";
import type { Dispatch, SetStateAction } from "react";

export type AssetClassTableProps = {
  assetClassOverrides: AssetClassOverride[] | undefined;
  draftReturns: Record<number, string>;
  draftVols: Record<number, string>;
  editing: boolean;
  inputs: SimulationInputs;
  setDraftReturns: Dispatch<SetStateAction<Record<number, string>>>;
  setDraftVols: Dispatch<SetStateAction<Record<number, string>>>;
};

export function AssetClassTable({
  assetClassOverrides,
  draftReturns,
  draftVols,
  editing,
  inputs,
  setDraftReturns,
  setDraftVols,
}: AssetClassTableProps) {
  return (
    <>
      {!editing ? (
        <table className="text-label w-full border-collapse">
          <thead>
            <tr className="border-b">
              <th className="text-muted py-1 pr-2 text-left font-medium">
                Asset Class
              </th>
              {CLASS_TABLE_HEADERS.map((header) => (
                <th
                  key={header}
                  className="text-muted px-1.5 py-1 text-right font-medium"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {inputs.assetClasses.map((ac) => {
              const isOverridden =
                assetClassOverrides?.some((o) => o.id === ac.id) ?? false;
              const allocationPercent =
                (inputs.currentAllocation[ac.id] ?? 0) * 100;
              const figure = `px-1.5 py-0.5 text-right font-medium tabular-nums ${isOverridden ? "text-amber-800" : "text-primary"}`;
              return (
                <tr key={ac.id} className="border-subtle border-b">
                  <td
                    className={`py-0.5 pr-2 ${isOverridden ? "font-medium text-amber-800" : "text-muted"}`}
                  >
                    {ac.name}
                  </td>
                  <td className={figure}>
                    {formatPercent(ac.compoundedReturn, 1)}
                  </td>
                  <td className="text-muted px-1.5 py-0.5 text-right tabular-nums">
                    {formatPercent(ac.compoundedWithInflation, 1)}
                  </td>
                  <td className={figure}>{formatPercent(ac.stdDev, 1)}</td>
                  <td className="text-muted px-1.5 py-0.5 text-right tabular-nums">
                    {allocationPercent > 0
                      ? formatPercent(allocationPercent / 100)
                      : "—"}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      ) : (
        <div className="space-y-1">
          <div className="text-caption text-faint grid grid-cols-[1fr_80px_80px] gap-1 px-0.5 font-medium">
            <span>Asset Class</span>
            <span className="text-center">Return % above inflation</span>
            <span className="text-center">Swing %</span>
          </div>
          {inputs.assetClasses.map((ac) => (
            <div
              key={ac.id}
              className="grid grid-cols-[1fr_80px_80px] items-center gap-1"
            >
              <span className="text-muted truncate text-xs">{ac.name}</span>
              <DraftPercentInput
                label={`${ac.name} Return %`}
                draft={draftReturns[ac.id]}
                rate={ac.compoundedReturn}
                onType={(text) =>
                  setDraftReturns((prev) => ({ ...prev, [ac.id]: text }))
                }
              />
              <DraftPercentInput
                label={`${ac.name} Swing %`}
                draft={draftVols[ac.id]}
                rate={ac.stdDev}
                onType={(text) =>
                  setDraftVols((prev) => ({ ...prev, [ac.id]: text }))
                }
              />
            </div>
          ))}
        </div>
      )}
    </>
  );
}
