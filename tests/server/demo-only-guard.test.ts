/**
 * A DEMO_ONLY server reads only a demo profile's data (src/server/trpc.ts's
 * demo-only guard): with no demo profile chosen, every procedure but demo.*
 * is refused, so nothing reads the database's own tables. Every mutation
 * but demo.* is refused, whoever asks. `isDemoOnly` is read at module
 * load, so each case imports a fresh module.
 */
import "../routers/setup-mocks";
import { describe, it, expect, vi, afterEach } from "vitest";
import type { Context } from "@/server/trpc";

const log = vi.hoisted(() => vi.fn());
vi.mock("@/lib/logger", async (original) => ({
  ...(await original<typeof import("@/lib/logger")>()),
  log,
}));

const originalDemoOnly = process.env.DEMO_ONLY;

afterEach(() => {
  if (originalDemoOnly !== undefined) process.env.DEMO_ONLY = originalDemoOnly;
  else delete process.env.DEMO_ONLY;
  vi.resetModules();
});

const CHOSEN: Context["source"] = { kind: "demo", profile: "single-income" };

function visitor(source: Context["source"]): Context {
  return {
    db: {} as Context["db"],
    session: {
      user: {
        id: "demo",
        name: "Demo User",
        email: "demo@demo.local",
        role: "viewer",
        permissions: [],
      },
      expires: "2099-12-31T23:59:59.999Z",
    },
    source,
  };
}

async function callerFor(source: Context["source"]) {
  const { createTRPCRouter, createCallerFactory, protectedProcedure } =
    await import("@/server/trpc");
  const router = createTRPCRouter({
    household: createTRPCRouter({
      read: protectedProcedure.query(() => "household data"),
    }),
    demo: createTRPCRouter({
      listProfiles: protectedProcedure.query(() => "profiles"),
    }),
  });
  return createCallerFactory(router)(visitor(source));
}

describe("the DEMO_ONLY guard", () => {
  it("refuses a read with no demo profile chosen, as an ended demo session", async () => {
    process.env.DEMO_ONLY = "true";
    const { DemoSessionEnded } = await import("@/lib/demo/session-ended");
    const caller = await callerFor({ kind: "none" });
    const refusal = await caller.household.read().catch((e: unknown) => e);
    expect(refusal).toMatchObject({ code: "PRECONDITION_FAILED" });
    expect((refusal as { cause?: unknown }).cause).toBeInstanceOf(
      DemoSessionEnded,
    );
  });

  it("doesn't log the refusal as a server error (a public demo sees many)", async () => {
    process.env.DEMO_ONLY = "true";
    log.mockClear();
    const caller = await callerFor({ kind: "none" });
    await caller.household.read().catch(() => undefined);
    expect(log).not.toHaveBeenCalledWith(
      "error",
      "trpc_error",
      expect.anything(),
    );
  });

  it("lets demo.* through with no demo profile (the picker)", async () => {
    process.env.DEMO_ONLY = "true";
    const caller = await callerFor({ kind: "none" });
    await expect(caller.demo.listProfiles()).resolves.toBe("profiles");
  });

  it("lets a read through once a demo profile is chosen", async () => {
    process.env.DEMO_ONLY = "true";
    const caller = await callerFor(CHOSEN);
    await expect(caller.household.read()).resolves.toBe("household data");
  });

  it("refuses every mutation of the app router but demo.*, even for an admin with a demo profile chosen", async () => {
    process.env.DEMO_ONLY = "true";
    const { createCallerFactory } = await import("@/server/trpc");
    const { appRouter } = await import("@/server/routers");
    const admin = visitor(CHOSEN);
    admin.session!.user.role = "admin";
    const caller = createCallerFactory(appRouter)(admin);
    const procedures: Record<string, unknown> = appRouter._def.procedures;
    const writes = Object.entries(procedures)
      .filter(
        ([p, proc]) =>
          (proc as { _def: { type: string } })._def.type === "mutation" &&
          !p.startsWith("demo."),
      )
      .map(([p]) => p);
    expect(writes.length).toBeGreaterThan(100);
    const got: string[] = [];
    for (const p of writes) {
      const fn = p
        .split(".")
        .reduce<unknown>(
          (node, key) => (node as Record<string, unknown>)[key],
          caller,
        ) as (input: unknown) => Promise<unknown>;
      const refusal: unknown = await fn("not-an-input").then(
        () => null,
        (e: unknown) => e,
      );
      const { code, message } = (refusal ?? {}) as {
        code?: string;
        message?: string;
      };
      got.push(
        `${p} ${code} ${/read-only demo/.test(message ?? "") ? "demo" : message}`,
      );
    }
    expect(got).toEqual(writes.map((p) => `${p} FORBIDDEN demo`));
    // A fresh import of the whole app router, every router's modules.
  }, 60_000);

  it("control: off DEMO_ONLY, the same admin call reaches the input check", async () => {
    delete process.env.DEMO_ONLY;
    const { createCallerFactory } = await import("@/server/trpc");
    const { appRouter } = await import("@/server/routers");
    const admin = visitor({ kind: "household" });
    admin.session!.user.role = "admin";
    const caller = createCallerFactory(appRouter)(admin);
    const refusal = await caller.settings.appSettings
      .upsert("not-an-input" as never)
      .catch((e: unknown) => e);
    expect(refusal).toMatchObject({ code: "BAD_REQUEST" });
    // A fresh import of the whole app router, every router's modules.
  }, 60_000);

  it("leaves a server that isn't DEMO_ONLY alone", async () => {
    delete process.env.DEMO_ONLY;
    const caller = await callerFor({ kind: "household" });
    await expect(caller.household.read()).resolves.toBe("household data");
  });
});
