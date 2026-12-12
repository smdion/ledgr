/**
 * The chat's admin settings: on/off, model and the two caps, each an app
 * setting with a shape checked on write (settings.appSettings.upsert) and
 * on read, where a value that doesn't fit is logged and reads as its default.
 */
import { inArray } from "drizzle-orm";
import { z } from "zod/v4";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import { CHAT_MODEL_IDS, DEFAULT_CHAT_MODEL } from "@/lib/config/chat-models";
import {
  SK_CHAT_DAILY_QUESTION_CAP,
  SK_CHAT_ENABLED,
  SK_CHAT_MODEL,
  SK_CHAT_TOOL_CALL_CAP,
  SK_CHAT_USAGE,
} from "@/lib/constants/settings-keys";
import { readStoredShape, storedValueLog } from "@/lib/db/stored-shape";
import { chatUsageSchema } from "./chat-usage";

const chatSettingFields = {
  enabled: {
    key: SK_CHAT_ENABLED,
    shape: z.boolean(),
    // Saving a key is the admin's opt-in; this turns the chat off without removing it.
    fallback: true,
  },
  model: {
    key: SK_CHAT_MODEL,
    shape: z.enum(CHAT_MODEL_IDS, {
      error: `The chat runs on ${CHAT_MODEL_IDS.join(" or ")}`,
    }),
    fallback: DEFAULT_CHAT_MODEL,
  },
  dailyQuestionCap: {
    key: SK_CHAT_DAILY_QUESTION_CAP,
    shape: z.number().int().min(1).max(10_000),
    fallback: 50,
  },
  toolCallCap: {
    key: SK_CHAT_TOOL_CALL_CAP,
    shape: z.number().int().min(1).max(50),
    fallback: 8,
  },
} as const;

type Fields = typeof chatSettingFields;
export type ChatSettings = {
  [K in keyof Fields]: z.output<Fields[K]["shape"]>;
};

/** Each chat setting's shape, by key, the daily counts' included:
 *  settings.appSettings.upsert checks writes against it. */
export const CHAT_SETTING_SHAPES: Record<string, z.ZodType> = {
  ...Object.fromEntries(
    Object.values(chatSettingFields).map((f) => [f.key, f.shape]),
  ),
  [SK_CHAT_USAGE]: chatUsageSchema,
};

/** The chat's settings, each stored value or its default. */
export async function loadChatSettings(db: DbOrTx): Promise<ChatSettings> {
  const fields = Object.entries(chatSettingFields);
  const rows = await db
    .select()
    .from(schema.appSettings)
    .where(
      inArray(
        schema.appSettings.key,
        fields.map(([, f]) => f.key),
      ),
    );
  const stored = new Map(rows.map((r) => [r.key, r.value]));
  const read = ([name, f]: (typeof fields)[number]) => {
    if (!stored.has(f.key)) return [name, f.fallback];
    const value = stored.get(f.key);
    const log = storedValueLog(`app_settings.${f.key}`);
    const checked = readStoredShape(value, f.shape, log);
    return [name, checked.fits ? checked.value : f.fallback];
  };
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- each entry is its field's checked value or its fallback
  return Object.fromEntries(fields.map(read)) as ChatSettings;
}
