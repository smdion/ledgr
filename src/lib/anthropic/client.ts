/** The Anthropic client, signed with the household's stored key only. */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";

export function anthropicClient(apiKey: string, timeout: number): Anthropic {
  // Never a token from the environment. One retry, while the person waits.
  return new Anthropic({ apiKey, authToken: null, timeout, maxRetries: 1 });
}
