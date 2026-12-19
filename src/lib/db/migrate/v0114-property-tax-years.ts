/** The property-tax-by-year tag, live and on restore: a year's entries become
 *  one before the unique index on the year goes on. The lowest id stays, with
 *  the taxes added and a note that keeps what each entry held. */
// No import from migration-converters.ts, which registers this one.
import { isEmpty, isRow, type Row, type Update } from "./converter-rows";
import { ConverterRefusal } from "./converter-refusal";

/** The property-tax-by-year tag. */
export const PROPERTY_TAX_YEARS_TAG = "0006_v0114_property_tax_years";

const TABLE = "property_taxes";

const missing = (value: unknown) =>
  isEmpty(value) || String(value).trim() === "";

/** A stored decimal as a number; null when it is missing or isn't one. */
function amount(value: unknown): number | null {
  if (missing(value)) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const cents = (n: number) => (Math.round(n * 100) / 100).toFixed(2);

/** An amount as the note shows it; text that isn't a number as it was stored. */
function shown(value: unknown): string {
  const n = amount(value);
  if (n === null) return String(value);
  const digits = cents(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${n < 0 ? "-" : ""}$${digits}`;
}

/** What each entry of the year held, then each entry's own note. */
function mergedNote(year: number, rows: readonly Row[]): string {
  const held = rows.map(
    (r) =>
      `${shown(r["tax_amount"])} (${missing(r["assessed_value"]) ? "no assessed value" : `assessed at ${shown(r["assessed_value"])}`})`,
  );
  const notes = rows
    .filter((r) => !missing(r["note"]))
    .map((r) => `"${String(r["note"]).trim()}"`);
  return (
    `${year} had ${rows.length} entries, now added together: ${held.join(", ")}.` +
    (notes.length > 0 ? ` Their notes: ${notes.join(", ")}.` : "")
  );
}

/** The assessed value every entry has, else null: never a pick or a sum. */
function sharedAssessedValue(rows: readonly Row[]): unknown {
  const first = amount(rows[0]!["assessed_value"]);
  return first !== null &&
    rows.every((r) => amount(r["assessed_value"]) === first)
    ? rows[0]!["assessed_value"]
    : null;
}

// Gated on structure (two or more rows of one year), so a replay finds one
// row a year and writes nothing.
export const PROPERTY_TAX_YEARS_CONVERTER = {
  tables: [TABLE],
  runs: "beforeSql",
  rowCounts: { shrinks: [TABLE] },
  refusals: {
    tax_amount_unreadable: {
      problem:
        "Property tax entries of the same year must be added together, and a tax amount isn't a number",
      upgradeFix:
        "Start the previous Ledgr version, correct or delete the entry on the House page, and upgrade again.",
      restoreFix:
        "Correct the tax amount in the backup file, or make a new backup, and restore again.",
      fields: ["tax_amount"],
    },
  },
  convert: (
    tables: Readonly<Record<string, readonly unknown[] | undefined>>,
  ) => {
    const byYear = new Map<number, Row[]>();
    for (const row of (tables[TABLE] ?? []).filter(isRow)) {
      const year = Number(row["year"]);
      byYear.set(year, [...(byYear.get(year) ?? []), row]);
    }
    const shared = [...byYear]
      .filter(([, rows]) => rows.length > 1)
      .sort(([a], [b]) => a - b)
      .map(
        ([year, rows]) =>
          [
            year,
            rows.sort((a, b) => Number(a["id"]) - Number(b["id"])),
          ] as const,
      );
    const unreadable = shared
      .flatMap(([, rows]) => rows)
      .filter((r) => amount(r["tax_amount"]) === null);
    if (unreadable.length > 0)
      throw new ConverterRefusal(
        "tax_amount_unreadable",
        { [TABLE]: unreadable.map((r) => Number(r["id"])) },
        ["tax_amount"],
      );
    const updates: Update[] = shared.map(([year, rows]) => ({
      table: TABLE,
      id: Number(rows[0]!["id"]),
      set: {
        tax_amount: cents(
          rows.reduce((sum, r) => sum + Number(r["tax_amount"]), 0),
        ),
        assessed_value: sharedAssessedValue(rows),
        note: mergedNote(year, rows),
      },
    }));
    const deletes = shared.flatMap(([, rows]) =>
      rows.slice(1).map((r) => ({ table: TABLE, id: Number(r["id"]) })),
    );
    return {
      updates,
      deletes,
      notes: shared.map(
        ([year, rows]) =>
          `property tax ${year}: ${rows.length} entries added into one`,
      ),
    };
  },
} as const;

export const PROPERTY_TAX_YEARS_TAG_CONVERTERS = {
  [PROPERTY_TAX_YEARS_TAG]: PROPERTY_TAX_YEARS_CONVERTER,
};
