/** The chat's model on the Anthropic API: model.ts's ChatModel over
 *  `client.beta.messages`, streamed. */
import "server-only";
import type Anthropic from "@anthropic-ai/sdk";
import { z } from "zod/v4";
import { anthropicClient } from "@/lib/anthropic/client";
import type { ToolDefinition } from "@/server/tools/registry";
import type { ChatModel } from "./model";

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
  // The wait for a reply to start; a streamed reply takes as long as it takes.
  const client = anthropicClient(apiKey, 180_000);
  return {
    create: async (request, { onText, signal }) => {
      const stream = client.beta.messages.stream(
        { ...request, tools: request.tools.map(toolOf) },
        { signal },
      );
      stream.on("text", (piece) => onText(piece));
      // The answer joins a reply's text blocks with a newline: so does this.
      let textBlocks = 0;
      stream.on("streamEvent", (event) => {
        if (
          event.type === "content_block_start" &&
          event.content_block.type === "text" &&
          textBlocks++ > 0
        )
          onText("\n");
      });
      return stream.finalMessage();
    },
  };
}
