/**
 * `demo.deactivateDemo`, on a real database: leaving a demo expires the demo
 * cookie and changes nothing the install stores.
 */
import "./setup-mocks";
import { describe, it, expect, vi } from "vitest";
import { cookies } from "next/headers";
import { demoRouter } from "@/server/routers/demo";
import { peopleProcedures } from "@/server/routers/people";
import { createTestCallerFor, seedPerson, viewerSession } from "./setup";

const createTestCaller = createTestCallerFor({
  ...peopleProcedures,
  demo: demoRouter,
});

describe("demo.deactivateDemo", () => {
  it("expires the demo cookie and leaves the household's data", async () => {
    const { caller, db, cleanup } = await createTestCaller(viewerSession);
    try {
      await seedPerson(db, "Alex");
      const before = await caller.people.list();
      expect(before).toHaveLength(1);
      const set = vi.fn();
      vi.mocked(cookies).mockResolvedValueOnce(
        // eslint-disable-next-line no-restricted-syntax -- a partial cookie store stands in for Next's request-scoped one
        { set } as unknown as Awaited<ReturnType<typeof cookies>>,
      );
      expect(await caller.demo.deactivateDemo()).toEqual({ ok: true });
      expect(set.mock.calls).toEqual([
        ["demo_active_profile", "", { path: "/", maxAge: 0, httpOnly: true }],
      ]);
      expect(await caller.people.list()).toEqual(before);
    } finally {
      cleanup();
    }
  });
});
