/**
 * Invented property tax entries for the property-tax-by-year tag: a loan, its linked refinance and
 * a loan linked to neither (an unlinked refinance, or a second home). The tag leaves one entry a
 * year. Amounts are invented.
 */

export const LOAN_IDS = [9, 10, 11] as const;

type Entry = {
  id: number;
  loan_id: (typeof LOAN_IDS)[number];
  year: number;
  assessed_value: string | null;
  tax_amount: string;
  note: string | null;
};

const entry = (
  id: number,
  loan_id: Entry["loan_id"],
  year: number,
  tax_amount: string,
  assessed_value: string | null,
  note: string | null,
): Entry => ({ id, loan_id, year, assessed_value, tax_amount, note });

export const ENTRIES: readonly Entry[] = [
  entry(1, 9, 2021, "3900.00", "340000.00", "Kept as it is"),
  // One value for the year, entered under both loans.
  entry(2, 9, 2022, "4000.10", "350000.00", "County bill"),
  entry(3, 10, 2022, "4200.20", "350000.00", "Second half"),
  // The higher id is listed first; the values differ.
  entry(5, 11, 2023, "1250.00", "120000.00", null),
  entry(4, 9, 2023, "4100.00", "355000.00", "  "),
  // Three entries, one with no value.
  entry(6, 9, 2024, "0.10", "355000.00", null),
  entry(7, 10, 2024, "0.20", null, "Small one"),
  entry(8, 11, 2024, "1234567.00", "355000.00", null),
];

/** What the tag leaves, oldest year first. */
export const MERGED: readonly Omit<Entry, "loan_id">[] = [
  {
    id: 1,
    year: 2021,
    assessed_value: "340000.00",
    tax_amount: "3900.00",
    note: "Kept as it is",
  },
  {
    id: 2,
    year: 2022,
    assessed_value: "350000.00",
    tax_amount: "8200.30",
    note: '2022 had 2 entries, now added together: $4,000.10 (assessed at $350,000.00), $4,200.20 (assessed at $350,000.00). Their notes: "County bill", "Second half".',
  },
  {
    id: 4,
    year: 2023,
    assessed_value: null,
    tax_amount: "5350.00",
    note: "2023 had 2 entries, now added together: $4,100.00 (assessed at $355,000.00), $1,250.00 (assessed at $120,000.00).",
  },
  {
    id: 6,
    year: 2024,
    assessed_value: null,
    tax_amount: "1234567.30",
    note: '2024 had 3 entries, now added together: $0.10 (assessed at $355,000.00), $0.20 (no assessed value), $1,234,567.00 (assessed at $355,000.00). Their notes: "Small one".',
  },
];

/** Each year's tax in cents: the tag moves none. */
export const centsByYear = (
  rows: readonly { year: number; tax_amount: string }[],
): Record<number, number> => {
  const out: Record<number, number> = {};
  for (const r of rows)
    out[r.year] =
      (out[r.year] ?? 0) + Math.round(Number(r["tax_amount"]) * 100);
  return out;
};
