/**
 * The household's one write lock. Every write transaction the app runs takes it as its first
 * statement and holds it to its end, so they run one at a time on PostgreSQL, as they do on SQLite
 * (sqlite-transactions.ts). What a transaction reads stays true until it commits. The lock comes
 * before any row lock, so two transactions never hold rows crosswise. The migrator and the
 * key-rotation script, which open their own connections, don't take it.
 *
 * A transaction waits only on the database: a network call inside one would hold up every save.
 * Open a nested one on `tx`, never on the outer handle, whose new connection would wait for this one.
 */
import { sql } from "drizzle-orm";
import { isPostgres } from "./dialect";
import { execRaw } from "./compat";

/** "LDGR" in ASCII: the first key, so no other advisory lock on the server's database matches. */
const LOCK_NAMESPACE = 0x4c444752;

/** Takes the lock until `tx` ends; taking it again in one transaction is free. A demo profile's
 *  schema is a household of its own, named here only while its search path isn't set yet. */
export async function lockHousehold(
  tx: Parameters<typeof execRaw>[0],
  demoSchema?: string,
): Promise<void> {
  if (!isPostgres()) return;
  const household = demoSchema ?? sql`current_schema()`;
  await execRaw(
    tx,
    sql`SELECT pg_advisory_xact_lock(${LOCK_NAMESPACE}::int4, hashtext(${household}::text))`,
  );
}

type Transaction = (
  run: (tx: Parameters<typeof execRaw>[0]) => Promise<unknown>,
  config?: { isolationLevel?: string },
) => Promise<unknown>;

/** A PostgreSQL handle whose transactions take the household's lock first. One that reads a single
 *  snapshot (a backup) doesn't: it writes nothing of the household's and holds up no save. */
export function withHouseholdLock<T extends { transaction: unknown }>(
  db: T,
): T {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- drizzle's own transaction, seen as the parts used here
  const begin = (db.transaction as Transaction).bind(db);
  const transaction: Transaction = (run, config) =>
    config?.isolationLevel === "repeatable read"
      ? begin(run, config)
      : begin(async (tx) => {
          await lockHousehold(tx);
          return run(tx);
        }, config);
  return Object.assign(db, { transaction });
}
