/**
 * contribution.computeSummary builds money so far one way for every viewer. What SimpleFIN has
 * seen since the record is in it only for a viewer who holds the portfolio permission (admins
 * hold all), through ctx.scope.can. The IRS limits count it for everyone.
 */
import "./setup-mocks";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  adminSession,
  createTestCallerFor,
  createViewerSessionWithPermissions,
  viewerSession,
} from "./setup";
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

describe("contribution.computeSummary money so far by permission", () => {
  afterEach(() => loadLive.mockClear());

  it.each([
    { who: "an admin", session: adminSession, seesFeeds: true },
    {
      who: "a viewer with portfolio",
      session: createViewerSessionWithPermissions(["portfolio"]),
      seesFeeds: true,
    },
    {
      who: "a viewer without portfolio",
      session: viewerSession,
      seesFeeds: false,
    },
    {
      who: "a viewer with another permission",
      session: createViewerSessionWithPermissions(["brokerage"]),
      seesFeeds: false,
    },
  ])("reads what the feeds saw: $who", async ({ session, seesFeeds }) => {
    const { caller, cleanup } = await createTestCaller(session);
    try {
      await caller.contribution.computeSummary();
    } finally {
      cleanup();
    }
    // The cards' read, then the limits': those count everyone's money whoever looks.
    expect(loadLive.mock.calls.map((args) => args[3])).toEqual([
      seesFeeds,
      true,
    ]);
  });
});
