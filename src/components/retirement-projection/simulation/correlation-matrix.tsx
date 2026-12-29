import type { SimulationInputs } from "./mc-simulation-types";
import { correlationTable } from "@/lib/pure/simulation/correlation-pairs";

export function correlationMatrix(inputs: SimulationInputs) {
  const { names, between } = correlationTable(
    inputs.assetClasses,
    inputs.correlations,
  );
  return (
    <div className="overflow-x-auto">
      <table className="text-caption border-collapse">
        <thead>
          <tr>
            <th className="text-faint py-0.5 pr-1.5 text-left font-medium" />
            {names.map((n) => (
              <th
                key={n}
                className="text-faint px-1 py-0.5 text-right font-medium whitespace-nowrap"
              >
                {n.length > 8 ? n.slice(0, 7) + "…" : n}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {names.map((row) => (
            <tr key={row} className="border-subtle border-t">
              <td className="text-muted py-0.5 pr-1.5 font-medium whitespace-nowrap">
                {row.length > 8 ? row.slice(0, 7) + "…" : row}
              </td>
              {names.map((col) => {
                const val = row === col ? 1 : between(row, col);
                const bg =
                  row === col
                    ? "bg-surface-elevated"
                    : val > 0.5
                      ? "bg-green-50 text-green-700"
                      : val > 0
                        ? "bg-green-50/50 text-green-700"
                        : val < -0.3
                          ? "bg-red-50 text-red-700"
                          : val < 0
                            ? "bg-red-50/50 text-red-700"
                            : "text-faint";
                return (
                  <td
                    key={col}
                    className={`px-1 py-0.5 text-right tabular-nums ${bg}`}
                  >
                    {val.toFixed(2)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
