/**
 * milestones.computeInputs' FI target: a year-end row with no target
 * (Social Security covers the Retirement budget) passes null, which the FI
 * milestone reads as "covered"; with no row, the FI basis's own target
 * (here no Budget, so 0, read as "unknown";
 * tests/pure/advice/milestones/journey.test.ts).
 */
import "./setup-mocks";
import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  adminSession,
  createTestCallerFor,
  seedJob,
  seedPerson,
  seedSnapshot,
} from "./setup";
import { milestonesRouter } from "@/server/routers/milestones";

const createTestCaller = createTestCallerFor({ milestones: milestonesRouter });

const history = vi.hoisted((): { mode: "real" | "covered" | "none" } => ({
  mode: "real",
}));

vi.mock("@/server/services/net-worth/year-end-history", async (orig) => {
  const real =
    await orig<typeof import("@/server/services/net-worth/year-end-history")>();
  return {
    ...real,
    buildYearEnd: async (...args: Parameters<typeof real.buildYearEnd>) => {
      const built = await real.buildYearEnd(...args);
      if (history.mode === "none") return { ...built, rows: [] };
      if (history.mode === "covered")
        return {
          ...built,
          rows: built.rows.map((r) => ({
            ...r,
            fiTarget: null,
            fiProgress: null,
          })),
          fi: { ...built.fi, fiTarget: null },
        };
      return built;
    },
  };
});

beforeEach(() => {
  history.mode = "real";
});

async function fiTargetInput() {
  const { caller, db, cleanup } = await createTestCaller(adminSession);
  try {
    const personId = await seedPerson(db, "Alex", "1990-01-01");
    seedJob(db, personId);
    // A snapshot, so the history has a row for the covered case to blank.
    if (history.mode === "covered") seedSnapshot(db);
    return (await caller.milestones.computeInputs()).fiTarget;
  } finally {
    cleanup();
  }
}

describe("milestones.computeInputs — the FI target", () => {
  it("passes a covered (null) target through as null", async () => {
    history.mode = "covered";
    expect(await fiTargetInput()).toBeNull();
  });

  it("reads the FI basis's target when there is no year-end row", async () => {
    history.mode = "none";
    expect(await fiTargetInput()).toBe(0);
  });
});
