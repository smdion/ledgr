/**
 * The savings funds' planned transactions: the ones typed or settled, which are stored, and the
 * extra-paycheck deposits ahead, worked out on each read from today's pay and routing. A deposit is
 * stored (`source = 'rule'`) only when someone settles it, at that day's amount.
 */
import { and, asc, eq, inArray } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import * as schema from "@/lib/db/schema";
import type { Db, DbOrTx } from "@/lib/db";
import { extraPaycheckDeposits } from "@/lib/pure/paycheck/extra-paycheck-savings";
import type { PlannedTxId } from "@/lib/pure/savings/savings-projection";
import { toNumber } from "@/lib/utils/numbers";
import { writtenRow } from "@/server/data/written-row";
import type { RequestScope } from "@/server/data/request-scope";
import { listActiveFundIds } from "@/server/data/savings-funds";
import { loadExtraPaycheckJobs } from "@/server/services/budget/extra-paycheck-months";

type Slot = { goalId: number; transactionDate: string };

/** The id of a deposit that isn't stored: its fund and month, the same on every read. */
const depositId = (slot: Slot) =>
  `extra-paycheck:${slot.goalId}:${slot.transactionDate}`;

/** The extra-paycheck deposits ahead, from this month on, settled or not. */
async function loadExtraPaycheckDeposits(scope: RequestScope) {
  const [jobs, funds] = await Promise.all([
    loadExtraPaycheckJobs(scope),
    scope.load(listActiveFundIds),
  ]);
  return extraPaycheckDeposits(
    jobs,
    new Set(funds.map((f) => f.id)),
    scope.asOf.getFullYear(),
  );
}

/** Every planned transaction by date, each with the months (`YYYY-MM`) it is settled for. */
export async function loadPlannedTransactions(scope: RequestScope) {
  const { savingsPlannedTransactions, savingsPlannedTxSettlements } = schema;
  const [rows, settlements, deposits] = await Promise.all([
    scope.db
      .select()
      .from(savingsPlannedTransactions)
      .orderBy(
        asc(savingsPlannedTransactions.transactionDate),
        asc(savingsPlannedTransactions.id),
      ),
    scope.db.select().from(savingsPlannedTxSettlements),
    loadExtraPaycheckDeposits(scope),
  ]);

  const settledById = new Map<number, string[]>();
  for (const s of settlements) {
    const months = settledById.get(s.plannedTxId) ?? [];
    months.push(s.occurrenceMonth.slice(0, 7));
    settledById.set(s.plannedTxId, months);
  }

  // An unsettled `rule` row is an earlier version's saved copy: the deposits replace it.
  const stored = rows
    .filter((t) => t.source !== "rule" || settledById.has(t.id))
    .map((t) => ({
      ...t,
      amount: toNumber(t.amount),
      settledOccurrences: settledById.get(t.id) ?? [],
    }));
  const settledSlots = new Set(
    stored.filter((t) => t.source === "rule").map(depositId),
  );
  const ahead = deposits
    .filter((d) => !settledSlots.has(depositId(d)))
    .map((d) => ({
      ...d,
      id: depositId(d),
      isRecurring: false,
      recurrenceMonths: null,
      transferPairId: null,
      source: "rule",
      settledOccurrences: new Array<string>(),
    }));
  return [...stored, ...ahead].sort((a, b) =>
    a.transactionDate.localeCompare(b.transactionDate),
  );
}

/** The stored rows one settlement covers: a transfer's two legs settle together, or money would
 *  vanish from (or reappear in) the combined projection. */
async function storedLegs(tx: DbOrTx, id: number): Promise<number[]> {
  const { savingsPlannedTransactions: planned } = schema;
  const [row] = await tx
    .select({ transferPairId: planned.transferPairId })
    .from(planned)
    .where(eq(planned.id, id));
  if (!row)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Planned transaction not found",
    });
  if (!row.transferPairId) return [id];
  const legs = await tx
    .select({ id: planned.id })
    .from(planned)
    .where(eq(planned.transferPairId, row.transferPairId));
  return legs.map((leg) => leg.id);
}

const alreadySettled = () =>
  new TRPCError({ code: "BAD_REQUEST", message: "Already settled." });

/** Stores an extra-paycheck deposit so it can be settled; refused when its fund and month already
 *  hold a settled one. */
async function storeDeposit(
  tx: DbOrTx,
  {
    goalId,
    transactionDate,
    amount,
    description,
  }: Slot & {
    amount: number;
    description: string;
  },
): Promise<number> {
  const {
    savingsPlannedTransactions: planned,
    savingsPlannedTxSettlements: settlements,
  } = schema;
  const settled = await tx
    .select({ id: planned.id })
    .from(planned)
    .innerJoin(settlements, eq(settlements.plannedTxId, planned.id))
    .where(
      and(
        eq(planned.source, "rule"),
        eq(planned.goalId, goalId),
        eq(planned.transactionDate, transactionDate),
      ),
    );
  if (settled.length > 0) throw alreadySettled();
  const row = await tx
    .insert(planned)
    .values({
      goalId,
      transactionDate,
      amount: String(amount),
      description,
      source: "rule",
    })
    .returning({ id: planned.id })
    .then(writtenRow("Planned transaction"));
  return row.id;
}

/** Settles each occurrence, all or none. */
export async function settleOccurrences(
  ctx: { db: Db; scope: RequestScope },
  occurrences: { plannedTxId: PlannedTxId; occurrenceMonth: string }[],
) {
  const deposits = new Map(
    occurrences.some((o) => typeof o.plannedTxId === "string")
      ? (await loadExtraPaycheckDeposits(ctx.scope)).map((d) => [
          depositId(d),
          d,
        ])
      : [],
  );
  const { savingsPlannedTxSettlements: settlements } = schema;
  await ctx.db.transaction(async (tx) => {
    // Settling one leg of a transfer settles both, so the other leg in the same call is done.
    const done = new Set<string>();
    for (const { plannedTxId, occurrenceMonth } of occurrences) {
      if (done.has(`${plannedTxId}:${occurrenceMonth}`)) continue;
      let ids: number[];
      if (typeof plannedTxId === "number")
        ids = await storedLegs(tx, plannedTxId);
      else {
        const deposit = deposits.get(plannedTxId);
        if (!deposit || !deposit.transactionDate.startsWith(occurrenceMonth))
          throw new TRPCError({
            code: "NOT_FOUND",
            message: "Planned transaction not found",
          });
        ids = [await storeDeposit(tx, deposit)];
      }
      const monthDate = `${occurrenceMonth}-01`;
      const settled = await tx
        .select({ id: settlements.id })
        .from(settlements)
        .where(
          and(
            inArray(settlements.plannedTxId, ids),
            eq(settlements.occurrenceMonth, monthDate),
          ),
        );
      if (settled.length > 0) throw alreadySettled();
      await tx
        .insert(settlements)
        .values(
          ids.map((id) => ({ plannedTxId: id, occurrenceMonth: monthDate })),
        );
      for (const id of [plannedTxId, ...ids])
        done.add(`${id}:${occurrenceMonth}`);
    }
  });
  return { ok: true };
}
