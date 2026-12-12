/**
 * Chat router: the stored Anthropic API key and the chat's settings.
 * Saving and removing the key are admin-only, as the Integrations page is;
 * getStatus is protected and never returns the key.
 */

import { z } from "zod/v4";
import { adminProcedure, createTRPCRouter, protectedProcedure } from "../trpc";
import {
  saveAnthropicConnection,
  removeAnthropicConnection,
} from "@/lib/anthropic/connection";
import { readStoredCredentials } from "@/lib/db/stored-credentials";
import { loadChatSettings } from "@/server/data/chat-settings";

export const chatRouter = createTRPCRouter({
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

  /** On/off, model and caps as they apply (stored, else the default), for the settings card. */
  getSettings: adminProcedure.query(({ ctx }) => loadChatSettings(ctx.db)),

  /** The saved key's status (none, unreadable or ok), and whether the chat panel shows: a readable key, chat on, no demo profile or demo server. */
  getStatus: protectedProcedure.query(async ({ ctx }) => {
    const saved = await readStoredCredentials(ctx.db, "anthropic");
    const { enabled } = await loadChatSettings(ctx.db);
    const demo = !!ctx.demoSchema || process.env.DEMO_ONLY === "true";
    const available = saved.status === "ok" && enabled && !demo;
    return { credentials: saved.status, available };
  }),
});
