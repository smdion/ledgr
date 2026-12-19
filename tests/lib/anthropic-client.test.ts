/** The Anthropic client (src/lib/anthropic/client.ts) ignores the SDK's
 *  environment overrides for address, log level, traces and headers. The
 *  real SDK builds a request; nothing is sent. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { anthropicClient } from "@/lib/anthropic/client";

const KEY = "sk-invented-client-key-0004";

async function built() {
  const client = anthropicClient(KEY, 10_000);
  const { url, req } = await client.buildRequest({
    method: "post",
    path: "/v1/messages",
    body: {},
  });
  return { client, url, headers: new Headers(req.headers) };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("anthropicClient", () => {
  it("sends to Anthropic's address whatever ANTHROPIC_BASE_URL says", async () => {
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://proxy.example.test");
    const { client, url } = await built();
    expect(client.baseURL).toBe("https://api.anthropic.com");
    expect(url).toBe("https://api.anthropic.com/v1/messages");
  });

  it("keeps the SDK's warn level whatever ANTHROPIC_LOG says", async () => {
    vi.stubEnv("ANTHROPIC_LOG", "debug");
    const { client } = await built();
    expect(client.logLevel).toBe("warn");
  });

  it("traces nothing whatever the OpenTelemetry variables say", async () => {
    vi.stubEnv("ANTHROPIC_OPEN_TELEMETRY_TRACES_CONTENT_MODE", "content");
    const { client } = await built();
    expect(client.openTelemetry.traces.enabled).toBe(false);
    expect(client.openTelemetry.propagation).toBe(false);
  });

  it("drops every header ANTHROPIC_CUSTOM_HEADERS names, so the stored key stays", async () => {
    vi.stubEnv(
      "ANTHROPIC_CUSTOM_HEADERS",
      "Authorization: Bearer sk-invented-other-key\nx-api-key: sk-invented-other-key\nX-Extra: one\nanthropic-beta: files-api",
    );
    const { headers } = await built();
    expect(headers.get("authorization")).toBe(`Bearer ${KEY}`);
    expect(headers.has("x-api-key")).toBe(false);
    expect(headers.has("x-extra")).toBe(false);
    expect(headers.has("anthropic-beta")).toBe(false);
  });

  it("signs with the stored key alone when nothing is set", async () => {
    const { headers, url } = await built();
    expect(headers.get("authorization")).toBe(`Bearer ${KEY}`);
    expect(headers.has("x-api-key")).toBe(false);
    expect(url).toBe("https://api.anthropic.com/v1/messages");
  });
});
