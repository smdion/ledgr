/**
 * Chat router: the stored Anthropic API key and the chat's settings.
 * Saving the key and choosing the models are admin-only, as the Integrations
 * page is; getStatus is protected and never returns the key.
 */

import { TRPCError } from "@trpc/server";
import { z } from "zod/v4";
import {
  adminProcedure,
  createTRPCRouter,
  protectedProcedure,
  type Context,
} from "../trpc";
import {
  getAnthropicApiKey,
  saveAnthropicConnection,
  removeAnthropicConnection,
} from "@/lib/anthropic/connection";
import { listAnthropicModels } from "@/lib/anthropic/models";
import { zYear } from "@/lib/utils/zod-fields";
import {
  describeHouseholdTables,
  queryHousehold,
} from "@/server/services/household-query";
import type { ChatModelOption } from "@/lib/config/chat-models";
import {
  chatEffortSchema,
  chatModelIdSchema,
} from "@/lib/config/chat-models.schema";
import {
  SK_CHAT_ALLOWED_MODELS,
  SK_CHAT_EFFORT,
  SK_CHAT_MODEL,
} from "@/lib/constants/settings-keys";
import type { Db } from "@/lib/db";
import { readStoredCredentials } from "@/lib/db/stored-credentials";
import { log } from "@/lib/logger";
import { loadChatSettings } from "@/server/data/chat-settings";
import { lockForTransaction } from "@/server/data/lock-row";
import { upsertSetting } from "@/server/data/settings";

/** A demo profile or a demo server: the chat is off there. */
const isDemo = (ctx: Pick<Context, "source">) =>
  ctx.source.kind !== "household";

/** The models Anthropic lists for the stored key; null when that list can't
 *  be had: no readable key, a demo, or no answer with a model in it. */
async function liveModels(
  ctx: Pick<Context, "db" | "source">,
): Promise<ChatModelOption[] | null> {
  const apiKey = isDemo(ctx) ? null : await getAnthropicApiKey(ctx.db);
  if (!apiKey) return null;
  const [listed] = await Promise.allSettled([listAnthropicModels(apiKey)]);
  if (listed.status === "fulfilled" && listed.value.length > 0)
    return listed.value;
  const failure = z
    .object({ reason: z.object({ status: z.number() }) })
    .safeParse(listed);
  log("warn", "chat_model_list_failed", {
    status: failure.success ? failure.data.reason.status : null,
  });
  return null;
}

const refuse = (message: string) =>
  new TRPCError({ code: "BAD_REQUEST", message });

/** Read the model choice and write one part of it as one step. */
function changeChoice(
  db: Db,
  change: (
    settings: Awaited<ReturnType<typeof loadChatSettings>>,
  ) => [key: string, value: unknown],
): Promise<void> {
  return db.transaction(async (tx) => {
    await lockForTransaction(tx, "chat-model-choice");
    const [key, value] = change(await loadChatSettings(tx));
    await upsertSetting(tx, key, value);
  });
}

/** The saved key's status, and whether the chat can be used here: a readable key, chat on, no
 *  demo profile or demo server. */
async function chatStatus(ctx: Pick<Context, "db" | "source">) {
  const saved = await readStoredCredentials(ctx.db, "anthropic");
  const { enabled } = await loadChatSettings(ctx.db);
  const available = saved.status === "ok" && enabled && !isDemo(ctx);
  return { credentials: saved.status, available };
}

/** The chat's own reads of the household's data: any signed-in person's, where the chat can be
 *  used. Off means off, for a request made without the chat too. */
const chatDataProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  if (!(await chatStatus(ctx)).available)
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "The chat isn't available on this server.",
    });
  return next();
});

export const chatRouter = createTRPCRouter({
  /** The tables this person may query through the chat, and what the transactions cover. */
  listDataTables: chatDataProcedure.query(({ ctx }) =>
    describeHouseholdTables(ctx),
  ),

  /** One SELECT over throwaway copies of the household's tables. */
  getDataRows: chatDataProcedure
    .input(
      z.object({
        sql: z.string().trim().min(1).max(8000),
        olderFromYear: zYear.optional(),
      }),
    )
    .query(({ ctx, input }) => queryHousehold(ctx, input)),

  /** The live model list, or null when it can't be fetched. */
  listModels: adminProcedure.query(async ({ ctx }) => ({
    models: await liveModels(ctx),
  })),

  /** Save the allowed models. A model added needs the live list, which also
   *  brings the kept ones up to date; without it they stay as stored. */
  setAllowedModels: adminProcedure
    .input(z.object({ ids: z.array(chatModelIdSchema).min(1).max(100) }))
    .mutation(async ({ ctx, input }) => {
      const live = await liveModels(ctx);
      await changeChoice(ctx.db, ({ model, allowedModels }) => {
        if (!input.ids.includes(model.id))
          throw refuse("Choose another model before you remove this one.");
        const known = new Map(
          [...allowedModels, ...(live ?? [])].map((m) => [m.id, m]),
        );
        const allowed = [...new Set(input.ids)].flatMap(
          (id) => known.get(id) ?? [],
        );
        if (input.ids.some((id) => !known.has(id)))
          throw refuse(
            live
              ? "Anthropic doesn't list that model."
              : "Couldn't fetch the model list, so no model was added.",
          );
        return [SK_CHAT_ALLOWED_MODELS, allowed];
      });
      return { ok: true as const };
    }),

  /** Choose the model in use, from the allowed ones. */
  setModel: adminProcedure
    .input(z.object({ id: chatModelIdSchema }))
    .mutation(async ({ ctx, input }) => {
      await changeChoice(ctx.db, ({ allowedModels }) => {
        if (!allowedModels.some((m) => m.id === input.id))
          throw refuse("Allow that model first.");
        return [SK_CHAT_MODEL, input.id];
      });
      return { ok: true as const };
    }),

  /** Choose the effort, from those the model in use takes. */
  setEffort: adminProcedure
    .input(z.object({ effort: chatEffortSchema }))
    .mutation(async ({ ctx, input }) => {
      await changeChoice(ctx.db, ({ model }) => {
        if (!model.efforts.includes(input.effort))
          throw refuse("The model in use doesn't take that effort level.");
        return [SK_CHAT_EFFORT, input.effort];
      });
      return { ok: true as const };
    }),

  /** Store the key encrypted (no call to Anthropic: the first question tests it). */
  saveKey: adminProcedure
    .input(z.object({ apiKey: z.string().trim().min(1).max(500) }))
    .mutation(async ({ ctx, input }) => {
      await saveAnthropicConnection(ctx.db, input.apiKey);
      return { ok: true as const };
    }),

  /** Remove the stored key: chat is then unavailable. */
  removeKey: adminProcedure.mutation(async ({ ctx }) => {
    await removeAnthropicConnection(ctx.db);
    return { ok: true as const };
  }),

  /** The settings as they apply (stored, else the default), for the settings card. */
  getSettings: adminProcedure.query(({ ctx }) => loadChatSettings(ctx.db)),

  /** The saved key's status (none, unreadable or ok), and whether the chat panel shows. */
  getStatus: protectedProcedure.query(({ ctx }) => chatStatus(ctx)),
});
