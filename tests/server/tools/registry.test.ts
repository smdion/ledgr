/**
 * The chat tool layer (src/server/tools/registry.ts): one registry of tools,
 * each one read procedure through the signed-in person's own caller, so the
 * session check, the demo guards, the permission gates and the per-person
 * rate limit apply to a tool exactly as they do to the page.
 */
import "../../routers/setup-mocks";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { z } from "zod/v4";
import { rateLimit } from "@/lib/rate-limit";
import type { Context } from "@/server/trpc";
import { createToolRegistry, defineTool } from "@/server/tools/registry";
import { adminSession, viewerSession } from "../../routers/setup";
import { createTestCaller } from "../../routers/setup-app";

const log = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logger", async (original) => ({
  ...(await original<typeof import("@/lib/logger")>()),
  log,
}));

const countSettings = defineTool({
  name: "count_settings",
  description: "How many app settings are saved.",
  input: z.strictObject({}),
  procedure: "settings.appSettings.list",
  args: () => undefined,
  shape: (rows) => ({ count: rows.length }),
});

const backupDetail = defineTool({
  name: "backup_detail",
  description: "One backup's table counts.",
  input: z.strictObject({ backup_id: z.number().int().positive() }),
  procedure: "version.getById",
  args: (input) => ({ id: input.backup_id }),
  shape: (backup) => backup,
});

const holdingsHealth = defineTool({
  name: "holdings_health",
  description: "Holdings checks (portfolio permission).",
  input: z.strictObject({}),
  procedure: "investments.computeHealth",
  args: () => undefined,
  shape: (health) => health,
});

const registry = createToolRegistry([
  countSettings,
  backupDetail,
  holdingsHealth,
]);

let cleanups: (() => void)[] = [];
afterEach(() => {
  for (const c of cleanups) c();
  cleanups = [];
});

/** A request context on a fresh test database, as createContext() gives a
 *  signed-in (or signed-out) request. */
async function contextFor(
  session: Context["session"],
  extra: Partial<Context> = {},
): Promise<Context> {
  const { rawDb, cleanup } = await createTestCaller(session);
  cleanups.push(cleanup);
  return { db: rawDb, session, source: { kind: "household" }, ...extra };
}

/** One call's outcome. */
async function runOne(
  tools: ReturnType<typeof createToolRegistry>,
  ctx: Context,
  name: string,
  input: unknown,
) {
  const [outcome] = await tools.run(ctx, [{ name, input }]);
  return outcome;
}

describe("tool definitions", () => {
  it("gives each tool a JSON Schema object generated from its Zod input", () => {
    const backup = registry.definitions.find((d) => d.name === "backup_detail");
    expect(backup).toEqual({
      name: "backup_detail",
      description: "One backup's table counts.",
      input_schema: expect.objectContaining({
        type: "object",
        properties: { backup_id: expect.objectContaining({ type: "integer" }) },
        required: ["backup_id"],
        additionalProperties: false,
      }),
    });
    expect(backup?.input_schema).not.toHaveProperty("$schema");
    expect(registry.definitions.map((d) => d.name)).toEqual([
      "count_settings",
      "backup_detail",
      "holdings_health",
    ]);
  });

  it("refuses a duplicate or malformed name", () => {
    expect(() => createToolRegistry([countSettings, countSettings])).toThrow(
      /duplicate tool name "count_settings"/,
    );
    expect(() =>
      createToolRegistry([{ ...countSettings, name: "Count Settings" }]),
    ).toThrow(/tool name "Count Settings"/);
  });

  it("refuses a tool whose procedure is not a query", () => {
    const writes = defineTool({
      name: "make_budget",
      description: "A write: never a tool.",
      input: z.strictObject({ name: z.string() }),
      // @ts-expect-error -- only query paths type-check
      procedure: "budget.createProfile",
      args: () => undefined,
      shape: (out: unknown) => out,
    });
    expect(() => createToolRegistry([writes])).toThrow(
      /"budget.createProfile" is not a query/,
    );
  });

  it("takes a tool that calls no procedure", () => {
    const { definitions } = createToolRegistry([
      {
        name: "read_docs",
        description: "Reads the docs.",
        input: z.strictObject({}),
        procedure: null,
        run: () => Promise.resolve("text"),
      },
    ]);
    expect(definitions.map((d) => d.name)).toEqual(["read_docs"]);
  });
});

describe("running a tool as the signed-in person", () => {
  beforeEach(() => {
    vi.mocked(rateLimit).mockClear();
    log.mockClear();
  });

  it("returns the shaped result of the tool's procedure", async () => {
    const ctx = await contextFor(viewerSession);
    expect(await runOne(registry, ctx, "count_settings", {})).toEqual({
      ok: true,
      content: { count: expect.any(Number) },
    });
  });

  it("maps the tool's input onto the procedure's input", async () => {
    const ctx = await contextFor(adminSession);
    // The procedure's input is `{ id }`: unmapped, it would refuse the call.
    expect(
      await runOne(registry, ctx, "backup_detail", { backup_id: 999 }),
    ).toEqual({ ok: true, content: null });
  });

  it("is refused for a signed-out request", async () => {
    const ctx = await contextFor(null);
    expect(await runOne(registry, ctx, "count_settings", {})).toMatchObject({
      ok: false,
      code: "UNAUTHORIZED",
    });
  });

  it("is refused where the person lacks the procedure's permission", async () => {
    const ctx = await contextFor(viewerSession);
    expect(await runOne(registry, ctx, "holdings_health", {})).toMatchObject({
      ok: false,
      code: "FORBIDDEN",
    });
  });

  it("spends the person's rate limit even from an internal context", async () => {
    const ctx = await contextFor(viewerSession, { internal: true });
    await runOne(registry, ctx, "count_settings", {});
    expect(vi.mocked(rateLimit)).toHaveBeenCalledWith(
      "authenticated:user:test-viewer",
      expect.any(Number),
      expect.any(Number),
    );
  });

  it("refuses input that doesn't fit, before calling anything", async () => {
    const ctx = await contextFor(adminSession);
    const outcome = await runOne(registry, ctx, "backup_detail", {
      backup_id: "seven",
    });
    expect(outcome).toMatchObject({ ok: false, code: "BAD_REQUEST" });
    expect(vi.mocked(rateLimit)).not.toHaveBeenCalled();
  });

  it("answers each of a turn's calls in order, a failure among them", async () => {
    const ctx = await contextFor(viewerSession);
    const outcomes = await registry.run(ctx, [
      { name: "holdings_health", input: {} },
      { name: "count_settings", input: {} },
    ]);
    expect(outcomes).toEqual([
      expect.objectContaining({ ok: false, code: "FORBIDDEN" }),
      { ok: true, content: { count: expect.any(Number) } },
    ]);
  });

  it("answers an unknown tool without throwing", async () => {
    const ctx = await contextFor(viewerSession);
    expect(await runOne(registry, ctx, "no_such_tool", {})).toMatchObject({
      ok: false,
      code: "NOT_FOUND",
    });
  });

  it("keeps a failing shaper's message out of the answer and logs the tool", async () => {
    const broken = createToolRegistry([
      defineTool({
        name: "count_settings",
        description: "A shaper that fails.",
        input: z.strictObject({}),
        procedure: "settings.appSettings.list",
        args: () => undefined,
        shape: () => {
          throw new Error("secret detail 12345");
        },
      }),
    ]);
    const ctx = await contextFor(viewerSession);
    const outcome = await runOne(broken, ctx, "count_settings", {});
    expect(outcome).toMatchObject({
      ok: false,
      code: "INTERNAL_SERVER_ERROR",
    });
    expect(JSON.stringify(outcome)).not.toContain("secret detail");
    expect(log).toHaveBeenCalledWith("error", "tool_shape_failed", {
      tool: "count_settings",
    });
  });
});
