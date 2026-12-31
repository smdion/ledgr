/**
 * The Coast FIRE reading's run names the growth choice the Simulation runs on: the profile's, read
 * from the request's shared projection run.
 */
import "../../../helpers/setup-mocks";
import { describe, expect, it, vi } from "vitest";
import {
  createReadMemo,
  createRequestScope,
} from "@/server/data/request-scope";
import { coastFireReading } from "@/server/services/readings/coast-fire";

vi.mock(
  import("@/server/services/projection/projection-run"),
  async (importOriginal) => ({
    ...(await importOriginal()),
    prepareProjectionRun: vi.fn(
      async () =>
        ({
          data: {},
          payload: {
            notConfigured: "no_retirement_budget",
            plan: { growthModel: { growthChoice: "aggressive" } },
          },
        }) as never,
    ),
  }),
);
vi.mock(
  import("@/server/services/readings/simulation-cache"),
  async (importOriginal) => ({
    ...(await importOriginal()),
    peekCoastFireRun: async () =>
      ({ result: {}, computedAt: "2026-01-01T00:00:00.000Z" }) as never,
  }),
);
vi.mock(
  import("@/lib/pure/retirement/coast-fire-reading"),
  async (importOriginal) => ({
    ...(await importOriginal()),
    coastFireReadingOf: () => ({}) as never,
  }),
);

describe("the Coast FIRE reading's run", () => {
  it("names the profile's growth choice", async () => {
    const db = { name: "the request's db" } as never;
    const scope = createRequestScope(
      db,
      new Date(2026, 0, 15),
      null,
      createReadMemo(),
    );
    const reading = await coastFireReading({ db, scope }, {} as never);
    expect(reading.run).toEqual({
      status: "ran",
      ranAt: "2026-01-01T00:00:00.000Z",
      preset: "aggressive",
    });
  });
});
