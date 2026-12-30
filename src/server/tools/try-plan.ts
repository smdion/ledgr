/** The chat's `try_plan` tool: the saved plan beside the same plan with one or more changes. */
import { z } from "zod/v4";
import { WHAT_IF_LEVERS } from "@/lib/config/what-if-levers";
import { defineTool, type QueryOutput } from "./registry";

const { retireYears, retirementSpending, extraSaving } = WHAT_IF_LEVERS;

export const planInput = z.strictObject({
  retire_years: z
    .int()
    .min(retireYears.min)
    .max(retireYears.max)
    .default(0)
    .describe("Whole years later; negative is sooner."),
  retirement_spending_monthly: z
    .number()
    .min(retirementSpending.min)
    .max(retirementSpending.max)
    .default(0)
    .describe("Dollars a month more in retirement; negative is less."),
  extra_saving_monthly: z
    .number()
    .min(extraSaving.min)
    .max(extraSaving.max)
    .default(0)
    .describe("Dollars a month more saved until retirement."),
});

type Side = Extract<
  QueryOutput<"projection.computePlanChange">,
  { savedPlan: unknown }
>["savedPlan"];

const wholeDollars = (value: number | null) =>
  value === null ? null : Math.round(value);

/** A side as the model reads it: forecasts in whole dollars. */
const shown = (side: Side) =>
  side && {
    ...side,
    nestEggAtRetirement: wholeDollars(side.nestEggAtRetirement),
    leftAtEnd: wholeDollars(side.leftAtEnd),
  };

export const planTool = defineTool({
  name: "try_plan",
  description:
    "Runs the saved retirement plan beside the same plan with one or more changes, at fixed returns, in today's dollars. Nothing is saved. Call it several times to search, such as for the earliest year the plan still lasts. It can't change returns, inflation, Social Security ages, or add a one-time cost, and it gives no odds.",
  input: planInput,
  procedure: "projection.computePlanChange",
  args: (input) => ({
    retireYears: input.retire_years,
    retirementSpending: input.retirement_spending_monthly,
    extraSaving: input.extra_saving_monthly,
  }),
  shape: (result) =>
    "refused" in result
      ? result
      : {
          ...result,
          savedPlan: shown(result.savedPlan),
          changedPlan: shown(result.changedPlan),
        },
});
