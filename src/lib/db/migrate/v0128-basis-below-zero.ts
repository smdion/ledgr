/** A saved Roth basis below zero becomes 0, what every figure counts it as; the row's own notes keep
 *  the figure that was there. Basis is money put in, so one below zero has no meaning. */
// No import from migration-converters.ts, which registers this one.
import type { Row, Update } from "./converter-rows";
import { rowsOf } from "./v0112-retirement-one-source";

const BASIS = "account_basis";

/** Each basis column and its name in the row's notes. */
const FIGURES = [
  ["contribution_basis", "contribution basis"],
  ["conversion_basis", "conversion basis"],
] as const;

function atZero(row: Row): Update[] {
  const below = FIGURES.filter(([column]) => Number(row[column]) < 0);
  if (below.length === 0) return [];
  const said = below.map(
    ([column, name]) =>
      `Ledgr changed the saved ${name} from ${Number(row[column]).toFixed(2)} to 0: a basis can't be below zero.`,
  );
  const notes = row["notes"];
  return [
    {
      table: BASIS,
      id: Number(row["id"]),
      set: {
        ...Object.fromEntries(below.map(([column]) => [column, "0"])),
        notes: [...(notes ? [String(notes)] : []), ...said].join(" "),
      },
    },
  ];
}

// Gated on a figure below zero: a replay finds none.
export const BASIS_BELOW_ZERO_CONVERTER = {
  tables: [BASIS],
  runs: "afterSql",
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const updates = rowsOf(tables, BASIS).flatMap(atZero);
    return {
      updates,
      notes: [
        `${updates.length} saved Roth basis rows below zero set to 0`,
        ...(updates.length > 0
          ? [
              `enter the real Roth basis for these on Performance or Tax Buckets: ${BASIS} ${updates.map((u) => u.id).join(", ")}`,
            ]
          : []),
      ],
    };
  },
} as const;
