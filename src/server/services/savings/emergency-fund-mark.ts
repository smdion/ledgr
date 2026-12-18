/** Writes that set the emergency fund, or could put it inside another fund or a goal inside it. */
import { eq } from "drizzle-orm";
import { TRPCError } from "@trpc/server";
import type { Db, DbOrTx } from "@/lib/db";
import * as schema from "@/lib/db/schema";
import {
  EMERGENCY_FUND_NESTING_REFUSAL,
  EMERGENCY_FUND_REFUSALS,
} from "@/lib/config/display-labels/emergency-fund-mark";
import { emergencyFundRefusal } from "@/lib/pure/savings/emergency-fund-mark";
import { lockSavingsFunds } from "@/server/data/lock-row";
import { loadSavingsFunds } from "@/server/data/savings-funds";

/** Moves the mark to a fund, which becomes a Fixed Goal, and clears it from every other. A fund
 *  that can't hold it is refused, and the mark stays where it was. */
export function setEmergencyFund(db: Db, id: number) {
  return db.transaction(async (tx) => {
    await lockSavingsFunds(tx);
    const funds = await loadSavingsFunds(tx);
    const fund = funds.find((f) => f.id === id);
    if (!fund)
      throw new TRPCError({
        code: "NOT_FOUND",
        message: "Savings goal not found",
      });
    const refusal = emergencyFundRefusal(fund, funds);
    if (refusal)
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: EMERGENCY_FUND_REFUSALS[refusal],
      });
    await tx.update(schema.savingsGoals).set({ isEmergencyFund: false });
    await tx
      .update(schema.savingsGoals)
      .set({ isEmergencyFund: true, targetMode: "fixed" })
      .where(eq(schema.savingsGoals.id, id));
  });
}

/** Runs a fund's save. One that puts it inside another fund is refused when either is the
 *  emergency fund, checked under the lock that setting the emergency fund takes. */
export function savingFund<T>(
  db: Db,
  fund: { id?: number; parentGoalId?: number | null | undefined },
  save: (db: DbOrTx) => Promise<T>,
): Promise<T> {
  const { id, parentGoalId } = fund;
  if (parentGoalId == null) return save(db);
  return db.transaction(async (tx) => {
    await lockSavingsFunds(tx);
    const marked = (await loadSavingsFunds(tx)).find((f) => f.isEmergencyFund);
    if (marked && (marked.id === id || marked.id === parentGoalId))
      throw new TRPCError({
        code: "BAD_REQUEST",
        message: EMERGENCY_FUND_NESTING_REFUSAL,
      });
    return save(tx);
  });
}
