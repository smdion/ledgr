/**
 * Every way to write goes through one gate (RULES § Security 1): an admin.
 * Each mutation in the app router is an admin procedure, or it is on the
 * reviewed exception list below with its reason. A signed-in viewer is
 * refused (FORBIDDEN, not just any error) by every gated one, before its
 * input is read. The API routes, which bypass the router, are listed too,
 * each with the check its file must make.
 */
import "./setup-mocks";
import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { TRPCError } from "@trpc/server";
import { viewerSession } from "./setup";
import { createTestCaller } from "./setup-app";

/** Mutations someone who isn't an admin may run, each with its reason. A new
 *  entry needs the same review as a change to a procedure's gate. */
const UNGATED_MUTATIONS: Record<string, string> = {
  "settings.createLocalAdmin":
    "the first admin on a fresh install (no session yet), with the setup code from the server's log; refused once firstRunState says an admin exists",
  "demo.activateProfile":
    "sets the demo cookie (session state, not household data); refused unless DEMO_ONLY",
  "milestones.recordReached":
    "records a milestone first reached, a fact derived from the household's own data, on any viewer's page load",
};

const ADMIN_CHECK = /await versionRouteCaller\(auth\)/;
const CRON_CHECK = /cronRoute\(request,|validateCronBearerRequest\(request\)/;
/** A method a route file answers. */
const HANDLER = /^export .*\b(GET|POST|PUT|PATCH|DELETE)\b/gm;

/** Every API route: the check its file makes, or why it needs none. */
const API_ROUTES: Record<string, RegExp | string> = {
  "auth/[...nextauth]": "signs people in and out",
  chat: "reads only; its context is the signed-in person's (chat-route.test.ts)",
  health: "says the server is up, and nothing about the household",
  "health/detailed": CRON_CHECK,
  "market-closes/refresh": CRON_CHECK,
  "paycheck/net-pay-renewal": CRON_CHECK,
  "sec/weekly": CRON_CHECK,
  "simplefin/daily": CRON_CHECK,
  "tax-data/weekly": CRON_CHECK,
  "trpc/[trpc]": "serves the router; each procedure's gate is swept below",
  "versions/daily": CRON_CHECK,
  "versions/export": ADMIN_CHECK,
  "versions/import": ADMIN_CHECK,
};

type Proc = { _def: { type: string; meta?: { auth?: string } } };

async function mutations(): Promise<[string, string | undefined][]> {
  const { appRouter } = await import("@/server/routers");
  const procedures: Record<string, unknown> = appRouter._def.procedures;
  return Object.entries(procedures)
    .filter(([, p]) => (p as Proc)._def.type === "mutation")
    .map(([name, p]) => [name, (p as Proc)._def.meta?.auth]);
}

// A value no procedure's input accepts: a gated call is refused before its
// input is read, so nothing is written.
const BAD = "not-an-input" as never;

/** The call's error code, or "ok" when it resolved. */
async function outcome(call: () => Promise<unknown>): Promise<string> {
  try {
    await call();
    return "ok";
  } catch (e) {
    return e instanceof TRPCError ? e.code : String(e);
  }
}

/** Every named mutation, called by `session`, as "<name> <outcome>". */
async function outcomes(
  session: Parameters<typeof createTestCaller>[0],
  names: string[],
): Promise<string[]> {
  const { caller, cleanup } = await createTestCaller(session);
  try {
    const got: string[] = [];
    for (const name of names) {
      const fn = name
        .split(".")
        .reduce<unknown>(
          (node, key) => (node as Record<string, unknown>)[key],
          caller,
        ) as (input: unknown) => Promise<unknown>;
      got.push(`${name} ${await outcome(() => fn(BAD))}`);
    }
    return got;
  } finally {
    cleanup();
  }
}

describe("the admin gate over every mutation", () => {
  it("finds the app's mutations", async () => {
    expect((await mutations()).length).toBeGreaterThan(100);
  });

  it("is on every mutation, unless it is a listed exception", async () => {
    const ungated = (await mutations())
      .filter(
        ([name, auth]) => auth !== "admin" && !(name in UNGATED_MUTATIONS),
      )
      .map(([name, auth]) => `${name} (${auth})`);
    expect(ungated).toEqual([]);
  });

  it("lists only exceptions that exist and are still below an admin", async () => {
    const auth = new Map(await mutations());
    for (const name of Object.keys(UNGATED_MUTATIONS))
      expect([name, auth.get(name)]).toEqual([
        name,
        expect.stringMatching(/^(public|protected)$/),
      ]);
  });

  it("refuses a viewer on every gated mutation (FORBIDDEN)", async () => {
    const gated = (await mutations())
      .map(([name]) => name)
      .filter((name) => !(name in UNGATED_MUTATIONS));
    expect(await outcomes(viewerSession, gated)).toEqual(
      gated.map((name) => `${name} FORBIDDEN`),
    );
  });

  it("refuses a signed-out caller on every mutation but the first admin's", async () => {
    const all = (await mutations())
      .map(([name]) => name)
      .filter((name) => name !== "settings.createLocalAdmin");
    expect(await outcomes(null, all)).toEqual(
      all.map((name) => `${name} UNAUTHORIZED`),
    );
  });
});

describe("the check on every API route", () => {
  const API = path.resolve(__dirname, "../../src/app/api");
  const found = fs
    .readdirSync(API, { recursive: true, encoding: "utf8" })
    .filter((file) => /(^|\/)route\.tsx?$/.test(file))
    .map((file) => path.posix.dirname(file));

  it("is listed for each route, and only for routes that exist", () => {
    expect([...found].sort()).toEqual(Object.keys(API_ROUTES).sort());
  });

  it("is made in the route's own file, once for each method it answers", () => {
    const missing = Object.entries(API_ROUTES)
      .filter(([route, check]) => {
        if (typeof check === "string") return false;
        const text = fs.readFileSync(path.join(API, route, "route.ts"), "utf8");
        const methods = text.match(HANDLER)?.length ?? 0;
        const checks = text.match(new RegExp(check, "g"))?.length ?? 0;
        return methods === 0 || checks < methods;
      })
      .map(([route]) => route);
    expect(missing).toEqual([]);
  });
});
