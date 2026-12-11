/**
 * The chat's per-person daily question cap: one app setting (chat_usage)
 * holding the household day and each person's count that day. Checked and
 * raised in one step; a new day starts an empty map. Never listed.
 */
import { z } from "zod/v4";
import type { Db } from "@/lib/db";
import { SK_CHAT_USAGE } from "@/lib/constants/settings-keys";
import { zCalendarDate } from "@/lib/utils/zod-fields";
import { readStoredShape, storedValueLog } from "@/lib/db/stored-shape";
import { mergeSettingAtomically } from "./settings";

export const chatUsageSchema = z.object({
  day: zCalendarDate,
  counts: z.record(z.string(), z.number().int().min(0)),
});
type ChatUsage = z.output<typeof chatUsageSchema>;
const USAGE_LOG = storedValueLog(`app_settings.${SK_CHAT_USAGE}`);

export type ChatQuestionVerdict =
  | { allowed: true; used: number; next: ChatUsage }
  | { allowed: false; used: number; next: null };

/** Whether `userId` may ask one more question on `day` under `cap`, and the
 *  usage to store if so. A map from another day counts as no questions yet;
 *  so does one that doesn't fit its shape (logged), until this write. */
export function nextChatUsage(
  stored: unknown,
  day: string,
  userId: string,
  cap: number,
): ChatQuestionVerdict {
  const read =
    stored === null
      ? null
      : readStoredShape(stored, chatUsageSchema, USAGE_LOG);
  const counts = read?.fits && read.value.day === day ? read.value.counts : {};
  const used = Object.hasOwn(counts, userId) ? counts[userId]! : 0;
  if (used >= cap) return { allowed: false, used, next: null };
  const next = { day, counts: { ...counts, [userId]: used + 1 } };
  return { allowed: true, used: used + 1, next };
}

/** Count one question for `userId` on the household `day`, unless it would
 *  pass `cap`; two tabs at the cap can't both pass. @public — the chat route calls it. */
export async function consumeChatQuestion(
  db: Db,
  userId: string,
  day: string,
  cap: number,
): Promise<{ allowed: boolean; used: number }> {
  let verdict: ChatQuestionVerdict | undefined;
  await mergeSettingAtomically(db, SK_CHAT_USAGE, (stored) => {
    verdict = nextChatUsage(stored, day, userId, cap);
    return verdict.next;
  });
  return { allowed: verdict!.allowed, used: verdict!.used };
}
