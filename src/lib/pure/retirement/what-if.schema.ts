/** A plan what-if as a query takes it: one lever and one amount, within its bounds. */
import { z } from "zod/v4";
import { WHAT_IF_LEVERS } from "@/lib/config/what-if-levers";

const { retireYears, retirementSpending } = WHAT_IF_LEVERS;
const notZero = (value: number) => value !== 0;

export const zWhatIf = z.discriminatedUnion("lever", [
  z.strictObject({
    lever: z.literal("retireYears"),
    years: z.int().min(retireYears.min).max(retireYears.max).refine(notZero, {
      message: "A what-if moves retirement by a year or more.",
    }),
  }),
  z.strictObject({
    lever: z.literal("retirementSpending"),
    monthly: z
      .number()
      .min(retirementSpending.min)
      .max(retirementSpending.max)
      .refine(notZero, {
        message: "A what-if changes spending by some amount.",
      }),
  }),
]);

export type WhatIf = z.infer<typeof zWhatIf>;
