/**
 * The paycheck reading under the active profiles: each person's paycheck and the household's
 * tax as the Paycheck page computes them, with the contributions reading beside it, so money
 * paid outside payroll is read with the pay it comes from.
 */
import type { Db } from "@/lib/db";
import type { RequestScope } from "@/server/data/request-scope";
import { computePaycheckSummary } from "@/server/services/paycheck/summary";
import { contributionsReading } from "./contributions";

export async function paycheckReading(ctx: { db: Db; scope: RequestScope }) {
  const [pay, contributions] = await Promise.all([
    computePaycheckSummary(ctx, undefined),
    contributionsReading(ctx),
  ]);
  return { topic: "paycheck" as const, ...pay, contributions };
}
