import { zId } from "@/lib/utils/zod-fields";
import { profileSelectionSchema } from "@/lib/pure/household/profile-selection.schema";

/** What the strategy comparison and analysis both take: the plan. */
export const strategyScopeInput = {
  selection: profileSelectionSchema.optional(),
  snapshotId: zId.optional(),
};
