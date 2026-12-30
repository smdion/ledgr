/**
 * The tRPC route's body limit: a longer body answers 413 and saves nothing,
 * and the largest saves of a very large household all fit under it.
 */
import "../routers/setup-mocks";
import { describe, it, expect } from "vitest";
import type { z } from "zod/v4";
import { MAX_JSON_BODY_BYTES, withBodyLimit } from "@/lib/http/body-limit";
import * as schema from "@/lib/db/schema-sqlite";
import { createTestCaller } from "../routers/setup-app";
import { LARGEST_SAVES } from "../fixtures/largest-saves";
import { setupCodeFromLog } from "../helpers/setup-code";

/** As Next hands a route its request: a Proxy over it. */
const asNextGivesIt = (request: Request) =>
  new Proxy(request, {
    get(target, key) {
      const value: unknown = Reflect.get(target, key, target);
      return typeof value === "function" ? value.bind(target) : value;
    },
  });

/** A batched createLocalAdmin call, its JSON padded to over `bytes`, sent with no length. */
function createAdminCall(bytes: number): Request {
  const admin = {
    setupCode: setupCodeFromLog(),
    name: "First Admin",
    email: "admin@example.test",
    password: "Size-test-pass-1",
  };
  const text = JSON.stringify({ 0: admin }) + " ".repeat(bytes);
  const init: RequestInit & { duplex: "half" } = {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: new Blob([text]).stream(),
    duplex: "half",
  };
  return asNextGivesIt(
    new Request(
      "http://localhost/api/trpc/settings.createLocalAdmin?batch=1",
      init,
    ),
  );
}

describe("POST /api/trpc", () => {
  async function post(bytes: number) {
    const ctx = await createTestCaller(null);
    try {
      const { POST } = await import("@/app/api/trpc/[trpc]/route");
      const response = await POST(createAdminCall(bytes));
      const body: unknown = await response.json();
      const admins = await ctx.db.select().from(schema.localAdmins);
      return { status: response.status, body, admins: admins.length };
    } finally {
      ctx.cleanup();
    }
  }

  it("takes a body under the limit", async () => {
    expect(await post(MAX_JSON_BODY_BYTES - 1_000)).toMatchObject({
      status: 200,
      admins: 1,
    });
  });

  it("refuses a longer one with PAYLOAD_TOO_LARGE, and saves nothing", async () => {
    expect(await post(MAX_JSON_BODY_BYTES)).toMatchObject({
      status: 413,
      body: [{ error: { data: { code: "PAYLOAD_TOO_LARGE" } } }],
      admins: 0,
    });
  });
});

describe("withBodyLimit", () => {
  it("takes exactly the limit, and fails one byte over with the caller's error", async () => {
    const tooLarge = new Error("too large");
    const read = (limit: number) =>
      withBodyLimit(
        new Request("http://localhost/", { method: "POST", body: "12345" }),
        limit,
        tooLarge,
      ).text();
    expect(await read(5)).toBe("12345");
    await expect(read(4)).rejects.toBe(tooLarge);
  });

  it("leaves a request with no body as it is", () => {
    const request = new Request("http://localhost/");
    expect(withBodyLimit(request, 0, new Error("too large"))).toBe(request);
  });
});

describe("the largest saves", () => {
  it("fit their procedures' inputs, so the sizes are of saves the app takes", async () => {
    const { appRouter } = await import("@/server/routers");
    const procedures: Record<string, { _def: { inputs: z.ZodType[] } }> =
      appRouter._def.procedures as never;
    for (const [path, input] of Object.entries(LARGEST_SAVES)) {
      const parsed = procedures[path]!._def.inputs[0]!.safeParse(input);
      expect(parsed.error?.issues ?? [], path).toEqual([]);
    }
  });

  it("all fit in one request together, with room to spare", () => {
    const bytes = Buffer.byteLength(
      JSON.stringify(Object.values(LARGEST_SAVES)),
    );
    expect(bytes).toBeLessThan(MAX_JSON_BODY_BYTES / 1.5);
  });
});
