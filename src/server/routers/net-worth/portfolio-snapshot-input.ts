import { z } from "zod/v4";
import * as schema from "@/lib/db/schema";
import { zDecimalFor } from "@/lib/db/column-bounds";
import { zCalendarDate, zId } from "@/lib/utils/zod-fields";
import {
  accountCategoryEnum,
  parentCategoryEnum,
} from "@/lib/config/account-types";
import { PORTFOLIO_TAX_TYPE_VALUES } from "@/lib/config/enum-values";

export const portfolioSnapshotInput = z.object({
  snapshotDate: zCalendarDate,
  notes: z.string().nullable().optional(),
  accounts: z.array(
    z.object({
      institution: z.string().trim().min(1),
      taxType: z.enum(PORTFOLIO_TAX_TYPE_VALUES),
      accountType: z.enum(accountCategoryEnum()),
      subType: z.string().nullable().optional(),
      label: z.string().trim().nullable().optional(),
      parentCategory: z.enum(parentCategoryEnum()).optional(),
      amount: zDecimalFor(schema.portfolioAccounts.amount),
      ownerPersonId: zId.nullable(),
      performanceAccountId: zId.nullable().optional(),
      /** An account typed in the form: linked to the tracked one it names, or added. Needs the
       *  Performance permission, as adding an account does. */
      newAccount: z.boolean().optional(),
      /** Whether an account the snapshot adds was opened in its year, which sets where that year
       *  starts. Needs the Performance permission. */
      openedThatYear: z.boolean().optional(),
    }),
  ),
});
