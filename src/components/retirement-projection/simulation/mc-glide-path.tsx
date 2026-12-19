import type { SimulationInputs } from "./mc-simulation-types";
import { formatPercent } from "@/lib/utils/format";

export type GlidePathTableProps = {
  inputs: SimulationInputs;
};

export function GlidePathTable({ inputs }: GlidePathTableProps) {
  // The one row the current age falls under: the last at or below it, else the first.
  const ages = inputs.glidePath.map((g) => g.age);
  const nowAge = ages.filter((a) => a <= inputs.currentAge).at(-1) ?? ages[0];
  return (
    <div className="overflow-x-auto">
      <table className="text-label w-full border-collapse">
        <thead>
          <tr className="border-b">
            <th className="text-muted py-1 pr-2 text-left font-medium">Age</th>
            {inputs.assetClasses.map((ac) => (
              <th
                key={ac.id}
                className="text-muted px-1.5 py-1 text-right font-medium"
              >
                {ac.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {inputs.glidePath.map((gp) => {
            const isCurrentAge = gp.age === nowAge;
            return (
              <tr
                key={gp.age}
                className={`border-subtle border-b ${isCurrentAge ? "bg-blue-50/50" : ""}`}
              >
                <td className="text-muted py-0.5 pr-2 font-medium">
                  {gp.age}
                  {isCurrentAge && (
                    <span className="text-micro ml-1 text-blue-500">now</span>
                  )}
                </td>
                {inputs.assetClasses.map((ac) => {
                  const pct = (gp.allocations[ac.id] ?? 0) * 100;
                  return (
                    <td
                      key={ac.id}
                      className="text-secondary px-1.5 py-0.5 text-right tabular-nums"
                    >
                      {pct > 0 ? formatPercent(pct / 100) : "—"}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
