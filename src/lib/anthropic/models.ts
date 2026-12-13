/** The models the household's key can ask, from the Models API. */
import "server-only";
import { z } from "zod/v4";
import { CHAT_EFFORTS, type ChatModelOption } from "@/lib/config/chat-models";
import { chatModelIdSchema } from "@/lib/config/chat-models.schema";
import { log } from "@/lib/logger";
import { anthropicClient } from "./client";

const support = z.looseObject({ supported: z.boolean() }).nullish();

/** The parts of a listed model the chat reads. The API can say nothing
 *  about a model's capabilities or token cap. */
const listedModel = z.looseObject({
  id: chatModelIdSchema,
  display_name: z.string().min(1).max(200),
  max_tokens: z.number().int().positive().nullish(),
  capabilities: z
    .looseObject({
      effort: z
        .looseObject({
          supported: z.boolean(),
          low: support,
          medium: support,
          high: support,
          xhigh: support,
          max: support,
        })
        .nullish(),
    })
    .nullish(),
});

function optionOf(model: z.output<typeof listedModel>): ChatModelOption {
  const effort = model.capabilities?.effort;
  return {
    id: model.id,
    name: model.display_name,
    efforts: effort?.supported
      ? CHAT_EFFORTS.filter((level) => effort[level]?.supported)
      : [],
    maxTokens: model.max_tokens ?? null,
  };
}

/** Every page of the list, newest first. A model that doesn't parse is
 *  logged and left out; a failed call throws. */
export async function listAnthropicModels(
  apiKey: string,
): Promise<ChatModelOption[]> {
  const models: ChatModelOption[] = [];
  for await (const item of anthropicClient(apiKey, 15_000).models.list({
    limit: 1000,
  })) {
    const parsed = listedModel.safeParse(item);
    if (parsed.success) models.push(optionOf(parsed.data));
    else log("warn", "chat_model_unreadable", {});
  }
  return models;
}
