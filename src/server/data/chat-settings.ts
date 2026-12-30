/**
 * The chat's admin settings: on/off, the two caps, the models allowed, the
 * one in use and the effort. Each is an app setting with a shape, checked on
 * read, where a value that doesn't fit is logged and reads as its default.
 */
import { inArray } from "drizzle-orm";
import { z } from "zod/v4";
import * as schema from "@/lib/db/schema";
import type { DbOrTx } from "@/lib/db";
import {
  DEFAULT_CHAT_EFFORT,
  DEFAULT_CHAT_MODEL,
  type ChatEffort,
  type ChatModelOption,
} from "@/lib/config/chat-models";
import {
  chatEffortSchema,
  chatModelIdSchema,
  chatModelOptionSchema,
} from "@/lib/config/chat-models.schema";
import {
  SK_CHAT_ALLOWED_MODELS,
  SK_CHAT_DAILY_QUESTION_CAP,
  SK_CHAT_EFFORT,
  SK_CHAT_ENABLED,
  SK_CHAT_MODEL,
  SK_CHAT_TOOL_CALL_CAP,
  SK_CHAT_USAGE,
} from "@/lib/constants/settings-keys";
import { readStoredShape, storedValueLog } from "@/lib/db/stored-shape";
import { chatUsageSchema } from "./chat-usage";

/** The settings any admin setting write can save. */
const switchFields = {
  enabled: {
    key: SK_CHAT_ENABLED,
    shape: z.boolean(),
    // Saving a key is the admin's opt-in; this turns the chat off without removing it.
    fallback: true,
  },
  dailyQuestionCap: {
    key: SK_CHAT_DAILY_QUESTION_CAP,
    shape: z.number().int().min(1).max(10_000),
    fallback: 50,
  },
  toolCallCap: {
    key: SK_CHAT_TOOL_CALL_CAP,
    shape: z.number().int().min(1).max(50),
    // A question that compares years or groups categories takes about ten; this leaves room.
    fallback: 20,
  },
} as const;

/** The model choice, which the chat router writes. */
const choiceFields = {
  allowedModels: {
    key: SK_CHAT_ALLOWED_MODELS,
    shape: z.array(chatModelOptionSchema).min(1),
    fallback: [DEFAULT_CHAT_MODEL],
  },
  modelId: {
    key: SK_CHAT_MODEL,
    shape: chatModelIdSchema,
    fallback: DEFAULT_CHAT_MODEL.id,
  },
  effort: {
    key: SK_CHAT_EFFORT,
    shape: chatEffortSchema,
    fallback: DEFAULT_CHAT_EFFORT,
  },
} as const;

const chatSettingFields = { ...switchFields, ...choiceFields };

type Fields = typeof chatSettingFields;
type StoredChatSettings = {
  [K in keyof Fields]: z.output<Fields[K]["shape"]>;
};

export type ChatSettings = {
  enabled: boolean;
  dailyQuestionCap: number;
  toolCallCap: number;
  allowedModels: ChatModelOption[];
  /** The model in use, always one of the allowed. */
  model: ChatModelOption;
  /** The effort it's asked for; null sends none. */
  effort: ChatEffort | null;
};

/** Each shape settings.appSettings.upsert checks, by key, the daily
 *  counts' included. */
export const CHAT_SETTING_SHAPES: Record<string, z.ZodType> = {
  ...Object.fromEntries(
    Object.values(switchFields).map((f) => [f.key, f.shape]),
  ),
  [SK_CHAT_USAGE]: chatUsageSchema,
};

/** The stored model where it's allowed, else the default where that is,
 *  else the first allowed: never a model outside the list. */
function modelInUse(
  allowed: readonly ChatModelOption[],
  stored: string,
): ChatModelOption {
  const find = (id: string) => allowed.find((m) => m.id === id);
  return (
    find(stored) ??
    find(DEFAULT_CHAT_MODEL.id) ??
    allowed[0] ??
    DEFAULT_CHAT_MODEL
  );
}

/** The stored effort where the model takes it, else the default where it
 *  takes that, else none. */
function effortFor(
  model: ChatModelOption,
  stored: ChatEffort,
): ChatEffort | null {
  return (
    [stored, DEFAULT_CHAT_EFFORT].find((e) => model.efforts.includes(e)) ?? null
  );
}

async function readStoredChatSettings(db: DbOrTx): Promise<StoredChatSettings> {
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
  return Object.fromEntries(fields.map(read)) as StoredChatSettings;
}

/** The chat's settings as they apply: each stored value or its default,
 *  the model and effort held to what's allowed. */
export async function loadChatSettings(db: DbOrTx): Promise<ChatSettings> {
  const { modelId, effort, allowedModels, ...switches } =
    await readStoredChatSettings(db);
  const model = modelInUse(allowedModels, modelId);
  return {
    ...switches,
    allowedModels,
    model,
    effort: effortFor(model, effort),
  };
}
