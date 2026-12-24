/** The row an edit wrote: every edit of one row by id reads its answer through this. */
import { TRPCError } from "@trpc/server";

/**
 * `.returning().then(writtenRow("Loan"))`: the row the edit wrote. NOT_FOUND when it wrote
 * none (the row was deleted meanwhile), which rolls back the transaction it runs in, so an
 * edit never says it saved. A delete doesn't use this: a row already gone is what it asks for.
 */
export function writtenRow(what: string) {
  return <T>(rows: readonly T[]): T => {
    const [row] = rows;
    if (row === undefined)
      throw new TRPCError({ code: "NOT_FOUND", message: `${what} not found` });
    return row;
  };
}
