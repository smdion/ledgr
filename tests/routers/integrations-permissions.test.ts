/**
 * What an admin can do on the Integrations page still passes its gate: each
 * procedure stops at its input or an empty database, never at the gate.
 * permission-sweep.test.ts refuses a viewer on every one.
 */
import "./setup-mocks";
import { expect, it } from "vitest";
import { TRPCError } from "@trpc/server";
import { createTestCallerFor } from "./setup";
import { secRouter } from "@/server/routers/sec";
import { simplefinRouter } from "@/server/routers/simplefin";
import { syncRouter } from "@/server/routers/sync";
import { tiingoRouter } from "@/server/routers/tiingo";
import { chatRouter } from "@/server/routers/chat";
import { withCaller } from "../helpers/with-caller";

const createTestCaller = createTestCallerFor({
  chat: chatRouter,
  sec: secRouter,
  simplefin: simplefinRouter,
  sync: syncRouter,
  tiingo: tiingoRouter,
});

type Caller = Awaited<ReturnType<typeof createTestCaller>>["caller"];

// A value no procedure's input accepts: past the gate, it stops the call at
// the input and writes nothing.
const BAD = "not-an-input" as never;

it.each<[string, (c: Caller) => Promise<unknown>]>([
  ["simplefin.saveToken", (c) => c.simplefin.saveToken(BAD)],
  ["simplefin.testConnection", (c) => c.simplefin.testConnection()],
  ["simplefin.removeConnection", (c) => c.simplefin.removeConnection()],
  ["simplefin.syncNow", (c) => c.simplefin.syncNow()],
  ["sync.setActiveBudgetApi", (c) => c.sync.setActiveBudgetApi(BAD)],
  ["sync.syncAll", (c) => c.sync.syncAll(BAD)],
  ["tiingo.saveKey", (c) => c.tiingo.saveKey(BAD)],
  ["sec.saveContact", (c) => c.sec.saveContact(BAD)],
  ["sec.removeConnection", (c) => c.sec.removeConnection()],
  ["sec.refreshNow", (c) => c.sec.refreshNow()],
  ["chat.saveKey", (c) => c.chat.saveKey(BAD)],
  ["chat.setAllowedModels", (c) => c.chat.setAllowedModels(BAD)],
  ["chat.setModel", (c) => c.chat.setModel(BAD)],
  ["chat.setEffort", (c) => c.chat.setEffort(BAD)],
])("%s lets an admin through", async (_path, call) => {
  await withCaller(createTestCaller, async ({ caller }) => {
    const code = await call(caller).then(
      () => "ok",
      (e: unknown) => (e instanceof TRPCError ? e.code : String(e)),
    );
    expect(["FORBIDDEN", "UNAUTHORIZED"]).not.toContain(code);
  });
});
