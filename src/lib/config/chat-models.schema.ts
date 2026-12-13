/** The stored and listed shapes of the chat's model choice (chat-models.ts). */
import { z } from "zod/v4";
import { CHAT_EFFORTS } from "./chat-models";

export const chatModelIdSchema = z
  .string()
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,99}$/);

export const chatEffortSchema = z.enum(CHAT_EFFORTS);

export const chatModelOptionSchema = z.object({
  id: chatModelIdSchema,
  name: z.string().min(1).max(200),
  efforts: z.array(chatEffortSchema),
  maxTokens: z.number().int().positive().nullable(),
});
