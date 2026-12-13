/** The Anthropic client, signed with the household's stored key only. */
import "server-only";
import Anthropic from "@anthropic-ai/sdk";

export function anthropicClient(apiKey: string, timeout: number): Anthropic {
  // The SDK reads these from the environment. Env headers go after the key's,
  // so they could swap it; each option set here outranks its variables.
  delete process.env.ANTHROPIC_CUSTOM_HEADERS;
  return new Anthropic({
    apiKey,
    authToken: null,
    timeout,
    maxRetries: 1,
    baseURL: "https://api.anthropic.com",
    logLevel: "warn",
    openTelemetry: { traces: false, propagation: false },
  });
}
