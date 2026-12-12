/** The chat's model on the Anthropic API: chat.ts's ChatModel over
 *  `client.beta.messages`, with the server-side refusal fallback on. */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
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
 * Claude, asked with the household's stored key. A question the model
 * declines is re-run on the model Anthropic names for its refusal
 * category ("default" fallbacks); a decline by every model stays a refusal.
 */
export function claudeModel(apiKey: string): ChatModel<Block> {
  // Only the stored key signs a request, never a token from the environment.
  // A few minutes and one retry a call, while the person waits for the answer.
  const client = new Anthropic({
    apiKey,
    authToken: null,
    timeout: 180_000,
    maxRetries: 1,
  });
  return {
    create: (request) =>
      client.beta.messages.create({
        ...request,
        tools: request.tools.map(toolOf),
        betas: ["server-side-fallback-2026-07-01"],
        fallbacks: "default",
      }),
  };
}
