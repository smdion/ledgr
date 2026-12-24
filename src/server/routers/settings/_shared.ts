import { z } from "zod/v4";
import { settingValueSchema } from "@/lib/db/shapes/json-schemas";
import { adminProcedure } from "../../trpc";
import {
  SK_ACTIVE_RETIREMENT_PROFILE_ID,
  SK_TAX_FILING_STATUS,
} from "@/lib/constants/settings-keys";
import { netPayInputChanged } from "@/server/services/paycheck/net-pay-renewal";

/** Re-export the centralized settingValue schema for backward compatibility. */
export const settingValue = settingValueSchema;

/** adminProcedure for a write to a tax table a paycheck reads (withholding, contribution limits):
 *  renews the saved extra-paycheck net pay once the write succeeds. */
export const adminTaxTableProcedure = adminProcedure.use(
  async ({ ctx, next }) => {
    const result = await next();
    if (result.ok) await netPayInputChanged(ctx);
    return result;
  },
);

/** The settings that pick this year's return status, which sizes a shared family HSA limit. */
const CAP_SETTING_KEYS: readonly string[] = [
  SK_TAX_FILING_STATUS,
  SK_ACTIVE_RETIREMENT_PROFILE_ID,
];
const keyedInput = z.object({ key: z.string() });

/** adminProcedure for a write to one app setting: renews the saved net pay when its key is one of
 *  CAP_SETTING_KEYS. */
export const adminSettingProcedure = adminProcedure.use(
  async ({ ctx, next, getRawInput }) => {
    const result = await next();
    const sent = keyedInput.safeParse(await getRawInput());
    if (result.ok && sent.success && CAP_SETTING_KEYS.includes(sent.data.key))
      await netPayInputChanged(ctx);
    return result;
  },
);
