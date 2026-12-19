/** One asset class's return (-10% to 30% a year) and volatility (0 to 50%) override, as the
 *  Simulation takes it and a save stores it, each a fraction. The return is the rate the class
 *  compounds at, or its yearly average in a change saved before `compoundedReturn`. */
import { z } from "zod/v4";
import { zId } from "@/lib/utils/zod-fields";

const yearlyReturn = z.number().min(-0.1).max(0.3).optional();

export const assetClassOverrideSchema = z
  .object({
    id: zId,
    compoundedReturn: yearlyReturn,
    meanReturn: yearlyReturn,
    stdDev: z.number().min(0).max(0.5).optional(),
  })
  .refine(
    (o) => o.compoundedReturn === undefined || o.meanReturn === undefined,
    { message: "Give one return: compounded, or the yearly average" },
  );
