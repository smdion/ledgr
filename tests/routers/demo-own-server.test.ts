/**
 * The demo runs only as its own server: on a household install the demo's
 * procedures are refused before any demo is built. /demo's 404 is in
 * components/demo-layout.test.tsx; that a leftover demo cookie changes nothing
 * is in server/data-source-entry-points.test.ts.
 */
import "./setup-mocks";
import { describe, it, expect, afterEach, vi } from "vitest";
import { demoRouter } from "@/server/routers/demo";
import { buildDemoSchema } from "@/server/services/demo/demo-schema";
import { createTestCallerFor } from "./setup";

vi.mock("@/server/services/demo/demo-schema", () => ({
  buildDemoSchema: vi.fn(async () => "demo_single_income"),
}));

const createTestCaller = createTestCallerFor({ demo: demoRouter });

afterEach(() => vi.unstubAllEnvs());

describe("the demo on a household install", () => {
  it("refuses its procedures, an admin's too, and builds nothing", async () => {
    vi.stubEnv("DEMO_ONLY", undefined);
    const { caller, cleanup } = await createTestCaller();
    try {
      const refused = {
        code: "NOT_FOUND",
        message: "This server has no demo.",
      };
      await expect(caller.demo.listProfiles()).rejects.toMatchObject(refused);
      await expect(
        caller.demo.activateProfile({ slug: "single-income" }),
      ).rejects.toMatchObject(refused);
      expect(buildDemoSchema).not.toHaveBeenCalled();
    } finally {
      cleanup();
    }
  });
});
