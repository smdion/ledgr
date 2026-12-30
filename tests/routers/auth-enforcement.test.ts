/**
 * Who may do what across the real app router: a viewer reads what the pages
 * show and changes nothing; the connection's own checks are an admin's.
 * permission-sweep.test.ts walks every mutation.
 */
import "./setup-mocks";
import { describe, it, expect } from "vitest";
import { viewerSession } from "./setup";
import { createTestCaller } from "./setup-app";
import { withCaller } from "../helpers/with-caller";

const asViewer = () => createTestCaller(viewerSession);

describe("auth enforcement", () => {
  it("refuses someone who isn't signed in", async () => {
    await withCaller(
      () => createTestCaller(null),
      async ({ caller }) => {
        await expect(
          caller.budget.computeProfileTotals(),
        ).rejects.toMatchObject({ code: "UNAUTHORIZED" });
      },
    );
  });

  it("refuses a viewer who creates or renames a budget profile", async () => {
    await withCaller(asViewer, async ({ caller }) => {
      await expect(
        caller.budget.createProfile({ name: "Unauthorized" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
      await expect(
        caller.budget.renameProfile({ id: 1, name: "Renamed" }),
      ).rejects.toMatchObject({ code: "FORBIDDEN" });
    });
  });

  it.each([
    ["budget profiles", (c: Caller) => c.budget.computeProfileTotals()],
    ["the mortgage", (c: Caller) => c.mortgage.computeActiveSummary()],
    ["versions", (c: Caller) => c.version.list()],
    ["contributions", (c: Caller) => c.contribution.computeSummary()],
    ["holding history", (c: Caller) => c.investments.listHoldingPeriods()],
    ["holdings", (c: Caller) => c.investments.getHoldingsOverview()],
    ["holdings checks", (c: Caller) => c.investments.computeHealth()],
    ["account activity", (c: Caller) => c.investments.computeAccountInsights()],
    ["buying months", (c: Caller) => c.investments.computeBuyingMonths()],
  ])("lets a viewer read %s", async (_what, read) => {
    await withCaller(asViewer, async ({ caller }) => {
      await expect(read(caller)).resolves.toBeDefined();
    });
  });

  it("keeps the SimpleFIN connection test for an admin", async () => {
    await withCaller(asViewer, async ({ caller }) => {
      await expect(caller.simplefin.testConnection()).rejects.toMatchObject({
        code: "FORBIDDEN",
      });
    });
    await withCaller(createTestCaller, async ({ caller }) => {
      // No connection in the test database: a "not configured" answer, not a refusal.
      const result = await caller.simplefin.testConnection();
      expect(result.ok).toBe(false);
    });
  });
});

type Caller = Awaited<ReturnType<typeof createTestCaller>>["caller"];
