/**
 * contribution.computeSummary builds money so far one way for everyone: an admin and a viewer
 * both see what SimpleFIN has seen since the record.
 */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import { adminSession, createTestCallerFor, viewerSession } from "./setup";
import { contributionRouter } from "@/server/routers/contribution";
import type { loadLiveContributions } from "@/server/services/investments/live-contributions";

const createTestCaller = createTestCallerFor({
  contribution: contributionRouter,
});

const { loadLive } = vi.hoisted(() => ({
  loadLive: vi.fn<typeof loadLiveContributions>(async () => ({
    accounts: [],
    unlinked: new Map(),
    contributedThrough: new Map(),
  })),
}));
vi.mock("@/server/services/investments/live-contributions", async (orig) => ({
  ...(await orig<
    typeof import("@/server/services/investments/live-contributions")
  >()),
  loadLiveContributions: loadLive,
}));

describe("contribution.computeSummary money so far", () => {
  afterEach(() => loadLive.mockClear());

  it("reads the feeds the same way for an admin and a viewer", async () => {
    const reads = async (session: typeof adminSession) => {
      loadLive.mockClear();
      const { caller, cleanup } = await createTestCaller(session);
      try {
        await caller.contribution.computeSummary();
      } finally {
        cleanup();
      }
      return loadLive.mock.calls.map((args) => args.slice(1));
    };
    const admin = await reads(adminSession);
    expect(admin.length).toBeGreaterThan(0);
    expect(await reads(viewerSession)).toHaveLength(admin.length);
  });
});
