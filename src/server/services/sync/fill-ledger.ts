/**
 * Which SimpleFIN transactions a saved Performance / basis fill already counted, and how: one app
 * setting per scope and year. A basis row's baseline day is fixed at its first fill; a Performance
 * row stores its own day (`figures_through`).
 */
import { z } from "zod/v4";
import { zYear } from "@/lib/utils/zod-fields";
import { and, eq, gte, inArray, lte } from "drizzle-orm";
import * as schema from "@/lib/db/schema";
import { mergeSettingAtomically } from "@/server/data/settings";
import type { Db, DbOrTx } from "@/lib/db";

const FILL_LEDGER_KEY = "simplefin_fill_ledger";

type FillScope = "performance" | "basis";

type FillRecord = {
  /** Basis row id → the day its stored figures ran through before the first fill. */
  baselines: Record<string, string>;
  /** Transaction id → how it was counted ("removed" once taken back out). */
  counted: Record<string, string>;
};

type Ledger = Partial<Record<FillScope, Record<string, FillRecord>>>;

const day = z.iso.date();

/** What a form sends back with a save made from a fill. */
const zFill = z.object({
  year: zYear,
  counted: z.record(
    z.string(),
    z.string().regex(/^(?:[a-z_]+(?::conversion)?|removed)$/),
  ),
});
export const zBasisFill = zFill.extend({
  baselines: z.record(z.string(), day),
});
export const zPerformanceFill = zFill.extend({
  /** Row id → the day the filled figures run through, for each row saved as it was filled. */
  filled: z.record(z.string(), day),
});

async function readLedger(db: DbOrTx): Promise<Ledger> {
  const rows = await db
    .select({ value: schema.appSettings.value })
    .from(schema.appSettings)
    .where(eq(schema.appSettings.key, FILL_LEDGER_KEY));
  const v = rows[0]?.value;
  return v && typeof v === "object" ? (v as Ledger) : {};
}

export async function loadFillRecord(
  db: DbOrTx,
  scope: FillScope,
  year: number,
): Promise<FillRecord> {
  const r = (await readLedger(db))[scope]?.[year];
  return {
    baselines: r?.baselines ?? {},
    counted: r?.counted ?? {},
  };
}

/**
 * Merge a saved fill into the ledger. Only transactions that exist and
 * were posted in that year are recorded, and a row's baseline is fixed at
 * its first fill.
 */
export async function recordFill(
  tx: DbOrTx,
  scope: FillScope,
  fill: z.infer<typeof zFill> & Partial<z.infer<typeof zBasisFill>>,
) {
  const ids = Object.keys(fill.counted).map(Number).filter(Number.isInteger);
  const known = ids.length
    ? await tx
        .select({ id: schema.investmentTransactions.id })
        .from(schema.investmentTransactions)
        .where(
          and(
            inArray(schema.investmentTransactions.id, ids),
            gte(schema.investmentTransactions.posted, `${fill.year}-01-01`),
            lte(schema.investmentTransactions.posted, `${fill.year}-12-31`),
          ),
        )
    : [];
  // Two saves at once (Performance and Basis) must not drop each other's
  // fills: one read-change-write under the setting's lock.
  await mergeSettingAtomically(tx as Db, FILL_LEDGER_KEY, (stored) => {
    const ledger = (
      stored && typeof stored === "object" ? stored : {}
    ) as Ledger;
    const scoped = (ledger[scope] ??= {});
    // The year's first fill finds no record.
    const record = (scoped[fill.year] ??= { baselines: {}, counted: {} });
    for (const [row, baseline] of Object.entries(fill.baselines ?? {}))
      if (
        record.baselines[row] === undefined &&
        baseline >= `${fill.year - 1}-12-31` &&
        baseline <= `${fill.year}-12-31`
      )
        record.baselines[row] = baseline;
    for (const { id } of known) record.counted[id] = fill.counted[id]!;
    return ledger;
  });
}
