/** The stored correlation between each pair of asset classes, as numbers. */
import * as schema from "@/lib/db/schema";
import { toNumber } from "@/lib/utils/numbers";
import type { Db } from "@/lib/db";

/** Each stored pair with where its value comes from. */
export async function listSourcedCorrelationPairs(db: Db) {
  // By id, so which of two conflicting rows is the newer never depends on storage order.
  const rows = await db
    .select()
    .from(schema.assetClassCorrelations)
    .orderBy(schema.assetClassCorrelations.id);
  return rows.map((c) => ({
    classAId: c.classAId,
    classBId: c.classBId,
    correlation: toNumber(c.correlation),
    source: c.source,
  }));
}
export type SourcedCorrelation = Awaited<
  ReturnType<typeof listSourcedCorrelationPairs>
>[number];

/** Each stored pair as the engine takes it. */
export const enginePairs = (rows: readonly SourcedCorrelation[]) =>
  rows.map(({ source: _source, ...pair }) => pair);

export const listCorrelationPairs = async (db: Db) =>
  enginePairs(await listSourcedCorrelationPairs(db));
