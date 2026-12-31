/**
 * The money in so far that Net Worth and Compare Years read: one read when the page opens again,
 * whoever opens it.
 */
import "../../../helpers/setup-mocks";
import { expect, it, vi } from "vitest";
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

it("reads once, for an admin and a viewer alike", async () => {
  // No tracked account; the reads go to the mock.
  const accounts = { leftJoin: () => ({ orderBy: async () => [] }) };
  const db = {
    select: () => ({ from: () => accounts }),
  } as never;
  for (const role of ["viewer", "viewer", "admin"] as const) {
    const scope = createRequestScope(db, new Date(2026, 5, 15), { role });
    await loadAccountsSoFar({ db, scope }, [{ isCurrent: true }]);
  }
  expect(loadLiveContributions).toHaveBeenCalledTimes(1);
});
