import { eq, max } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import * as schema from "@/lib/db/schema";
import type { RateTables } from "@/lib/pure/tax/rate-tables";
import {
  isCompleteTaxDataYear,
  sameReferenceValue,
  shippedReferenceRows,
} from "@/lib/db/migrate/reference-reconcile-core";
import {
  approvedCommunityFile,
  readTaxDataFile,
} from "@/lib/db/migrate/reference-data";
import { citationsOf } from "@/lib/tax-data/validate";
import type { Db } from "@/lib/db";
import { writeStamp } from "@/lib/utils/clock";

// --- Where a figure came from (lib/db/migrate/reference-reconcile-core.ts) ---

type RefTable = (typeof SHIPPED_KEY)[keyof typeof SHIPPED_KEY];
/** Each table's natural key and value column, as the reconcile sees them. */
export const SHIPPED_KEY = {
  contribution_limits: {
    cols: ["taxYear", "limitType"],
    value: "value",
    json: false,
  },
  tax_brackets: {
    cols: ["taxYear", "filingStatus", "w4Checkbox"],
    value: "brackets",
    json: true,
  },
  ltcg_brackets: {
    cols: ["taxYear", "filingStatus"],
    value: "brackets",
    json: true,
  },
  irmaa_brackets: {
    cols: ["taxYear", "filingStatus"],
    value: "brackets",
    json: true,
  },
  fpl_by_household: { cols: ["taxYear"], value: "amounts", json: true },
} as const;

export const keyText = (vals: unknown[]) =>
  vals
    .map((v) => (typeof v === "boolean" ? (v ? "1" : "0") : String(v)))
    .join("|");

/** What Ledgr ships: the rows of the shipped file and any newer approved community update
 *  (neither deletable), and each IRS limit by `"year|type"` with its cited sources.
 *  Rebuilt only when the approved version changes. */
type Citation = { name: string; url: string | null };
type Shipped = {
  keys: Set<string>;
  years: Set<number>;
  limitValues: Map<string, number>;
  limitCitations: Map<string, Citation[]>;
  /** By year: each table section's citations (withholding, ltcg, …). */
  sectionCitations: Record<string, Partial<Record<TaxDataSection, Citation[]>>>;
  /** Each complete year's income tax rate tables: the files hold them, no table stores them. */
  rateTables: RateTables;
};
type TaxDataSection = "withholding" | "ltcg" | "irmaa";
const linked = (
  source: string,
  links: Record<string, string> | undefined,
): Citation[] =>
  citationsOf(source).map((name) => ({ name, url: links?.[name] ?? null }));
let shippedCache: { version: number; shipped: Shipped } | undefined;
export async function shippedData(db: Db): Promise<Shipped> {
  const [row] = (await db
    .select({ v: max(schema.taxDataUpdates.dataVersion) })
    .from(schema.taxDataUpdates)
    .where(eq(schema.taxDataUpdates.status, "applied"))) as {
    v: number | null;
  }[];
  const version = row?.v ?? 0;
  if (shippedCache?.version !== version) {
    const shippedFile = readTaxDataFile();
    const community = await approvedCommunityFile(db, shippedFile.dataVersion);
    const files = [shippedFile, ...(community ? [community] : [])];
    const rows = files.flatMap(shippedReferenceRows);
    shippedCache = {
      version,
      shipped: {
        keys: new Set(rows.map((r) => `${r.table}|${keyText(r.keyVals)}`)),
        years: new Set(rows.map((r) => Number(r.keyVals[0]))),
        // Later rows (the community file's) win.
        limitValues: new Map(
          rows
            .filter((r) => r.table === "contribution_limits")
            .map((r) => [keyText(r.keyVals), Number(r.value)]),
        ),
        limitCitations: new Map(
          files.flatMap((f) =>
            Object.entries(f.years).flatMap(([y, d]) =>
              Object.entries(d.limits).map(
                ([k, l]) =>
                  [
                    keyText([Number(y), k]),
                    linked(l.source, d.sources),
                  ] as const,
              ),
            ),
          ),
        ),
        // Later files (the community one) win, year by year.
        sectionCitations: Object.assign(
          {},
          ...files.map((f) =>
            Object.fromEntries(
              Object.entries(f.years).map(([y, d]) => [
                y,
                Object.fromEntries(
                  (["withholding", "ltcg", "irmaa"] as const).flatMap((s) =>
                    d[s] ? [[s, linked(d[s]!.source, d.sources)]] : [],
                  ),
                ),
              ]),
            ),
          ),
        ),
        rateTables: Object.fromEntries(
          files.flatMap((f) =>
            Object.entries(f.years).flatMap(([y, d]) =>
              d.incomeTax && isCompleteTaxDataYear(d)
                ? [[y, d.incomeTax.brackets]]
                : [],
            ),
          ),
        ),
      },
    };
  }
  return shippedCache.shipped;
}

/** The income tax rate tables this install has, by year. A withholding table edited in Settings
 *  doesn't change them. */
export async function incomeTaxRateTables(db: Db): Promise<RateTables> {
  return (await shippedData(db)).rateTables;
}

/** Does the tax data ship this row (same table and key)? */
export function isShipped(
  table: keyof typeof SHIPPED_KEY,
  row: Record<string, unknown>,
  shipped: Shipped,
): boolean {
  return shipped.keys.has(
    `${table}|${keyText(SHIPPED_KEY[table].cols.map((c) => row[c]))}`,
  );
}

/** Fields an edit sets: always the confirmation; `origin='user'` only when
 *  the figure actually changed (an unchanged save must not freeze a
 *  shipped figure against future corrections). */
export function editProvenance(
  spec: RefTable,
  before: Record<string, unknown> | undefined,
  next: unknown,
) {
  const changed =
    !before || !sameReferenceValue(before[spec.value], next, spec.json);
  return {
    confirmedAt: writeStamp(),
    ...(changed && { origin: "user" as const }),
  };
}

/** A shipped figure can't be deleted (the next start would add it back);
 *  reset it to the shipped value instead. */
export async function refuseShippedDelete(
  db: Db,
  table: keyof typeof SHIPPED_KEY,
  row: Record<string, unknown> | undefined,
) {
  if (row && isShipped(table, row, await shippedData(db)))
    throw new TRPCError({
      code: "BAD_REQUEST",
      message:
        "This is one of Ledgr's figures — use Reset to default instead of deleting it.",
    });
}
