/**
 * The money in so far that Net Worth and Compare Years read: one read when the page opens again,
 * and never one viewer's figures for another who may not see the bank feeds.
 */
import "../../../helpers/setup-mocks";
import { expect, it, vi } from "vitest";
import type { Permission } from "@/lib/config/permissions";
import { createRequestScope } from "@/server/data/request-scope";
import { loadLiveContributions } from "@/server/services/investments/live-contributions";
import { loadAccountsSoFar } from "@/server/services/net-worth/accounts-so-far";

vi.mock(
  import("@/server/services/investments/live-contributions"),
  async (importOriginal) => ({
    ...(await importOriginal()),
    loadLiveContributions: vi.fn(async () => ({ accounts: [] }) as never),
  }),
);

it("reads once for viewers with the same permission, and apart for one without it", async () => {
  // No tracked account; the reads go to the mock.
  const db = { select: () => ({ from: async () => [] }) } as never;
  const read = (permissions: Permission[]) => {
    const viewer = { role: "viewer" as const, permissions };
    const scope = createRequestScope(db, new Date(2026, 5, 15), viewer);
    return loadAccountsSoFar({ db, scope }, [{ isCurrent: true }]);
  };
  await read(["portfolio"]);
  await read(["portfolio"]);
  await read([]);
  const seesFeeds = vi
    .mocked(loadLiveContributions)
    .mock.calls.map((call) => call[3]);
  expect(seesFeeds).toEqual([true, false]);
});
