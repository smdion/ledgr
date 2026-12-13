/** The chat's model on the Anthropic API: chat.ts's ChatModel over
 *  `client.beta.messages`. */
import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { anthropicClient } from "@/lib/anthropic/client";
import type { ChatModel } from "./chat";
import type { ToolDefinition } from "./registry";

type Block = Anthropic.Beta.BetaContentBlock;

/** A tool's input schema as the API takes it: a JSON Schema object. */
const inputSchema = z.looseObject({
  type: z.literal("object"),
  properties: z.unknown().optional(),
  required: z.array(z.string()).optional(),
});

function toolOf(definition: ToolDefinition): Anthropic.Beta.BetaTool {
  return {
    name: definition.name,
    description: definition.description,
    input_schema: inputSchema.parse(definition.input_schema),
  };
}

/**
 * Claude, asked with the household's stored key. The request names no
 * fallback model, so only an allowed model answers and a decline stays a
 * refusal.
 */
export function claudeModel(apiKey: string): ChatModel<Block> {
  // A few minutes a call: an answer can take that long.
  const client = anthropicClient(apiKey, 180_000);
  return {
    create: (request) =>
      client.beta.messages.create({
        ...request,
        tools: request.tools.map(toolOf),
      }),
  };
}
