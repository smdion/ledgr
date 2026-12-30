/** Adds a performance account: the one way in, for the account forms and first-time setup. */
import { z } from "zod/v4";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { fitsColumnsOf } from "@/lib/db/column-bounds";
import { buildAccountLabel } from "@/lib/utils/format";
import {
  accountCategoryEnum,
  parentCategoryEnum,
  parentCategoryFor,
} from "@/lib/config/account-types";
import {
  ACCOUNT_OWNERSHIP_VALUES,
  RETIREMENT_BEHAVIOR_VALUES,
  CONTRIBUTION_SCALING_VALUES,
} from "@/lib/config/enum-values";
import { contributionScalingFor } from "@/lib/config/contribution-scaling";
import { JOINT_OWNER_LABEL } from "@/lib/config/display-labels/owners";
import { zId, zInt4, zNonNegativeDecimal } from "@/lib/utils/zod-fields";
import { personForSave } from "@/server/services/household/person-for-save";

export const performanceAccountInput = z.object({
  institution: z.string().trim().min(1),
  accountType: z.enum(accountCategoryEnum()),
  subType: z.string().nullable().optional(),
  label: z.string().trim().nullable().optional(),
  displayName: z.string().trim().nullable().optional(),
  ownerPersonId: zId.nullable().optional(),
  ownershipType: z.enum(ACCOUNT_OWNERSHIP_VALUES),
  retirementBehavior: z
    .enum(RETIREMENT_BEHAVIOR_VALUES)
    .default("stops_at_owner_retirement"),
  contributionScaling: z
    .enum(CONTRIBUTION_SCALING_VALUES)
    .default("scales_with_salary"),
  costBasis: zNonNegativeDecimal.default("0"),
  /** What a type that asks is saved with; any other takes its own (parentCategoryFor). */
  parentCategory: z.enum(parentCategoryEnum()),
  isActive: z.boolean().default(true),
  displayOrder: zInt4.default(0),
});

/** Each number within its column, for a create and an update. */
export const accountBounds = fitsColumnsOf(schema.performanceAccounts);

/** Inserts the account, its label built from owner, type and institution. Refused for an owner
 *  not among the people. */
export async function createPerformanceAccount(
  db: DbOrTx,
  input: z.output<typeof performanceAccountInput>,
) {
  const owner = await personForSave(
    db,
    { sent: input.ownerPersonId },
    "this account",
  );
  // The label names the owner; a joint account's says "Joint".
  const ownerName = input.ownershipType === "joint" ? JOINT_OWNER_LABEL : owner;
  const accountLabel = buildAccountLabel({
    ownerName,
    accountType: input.accountType,
    subType: input.subType ?? null,
    label: input.label ?? null,
    institution: input.institution,
  });
  const [created] = await db
    .insert(schema.performanceAccounts)
    .values({
      ...input,
      contributionScaling: contributionScalingFor(
        input.accountType,
        input.contributionScaling,
      ),
      accountLabel,
      parentCategory: parentCategoryFor(
        input.accountType,
        input.parentCategory,
      ),
      ownerPersonId: input.ownerPersonId ?? null,
      subType: input.subType ?? null,
      label: input.label ?? null,
    })
    .returning();
  return created;
}
