/**
 * The sidebar's data indicator: syncing, by click or when the data is stale,
 * is offered only to an admin.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const user = vi.hoisted(() => ({
  current: { name: "Alex", role: "admin" },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));

beforeEach(() => {
  resetTrpcMock();
  setQuery("sync.getSyncStatus", {
    service: "actual",
    credentials: "ok",
    lastSynced: null,
    autoSync: { enabled: true, staleHours: 6 },
  });
  setQuery("simplefin.getStatus", { credentials: "ok", lastSyncedAt: null });
});

async function renderIndicator() {
  const { DataFreshness } = await import("@/components/layout/data-freshness");
  render(
    <TooltipPrimitive.Provider>
      <DataFreshness />
    </TooltipPrimitive.Provider>,
  );
}

describe("DataFreshness", () => {
  it("never syncs for a viewer, and still shows the data", async () => {
    user.current = { name: "Sam", role: "viewer" };
    await renderIndicator();
    expect(mutationCalls("sync.syncAll")).toEqual([]);
    const indicator = screen.getByTitle("Data freshness");
    fireEvent.click(indicator);
    expect(mutationCalls("sync.syncAll")).toEqual([]);
    expect(mutationCalls("simplefin.syncNow")).toEqual([]);
    expect(indicator.textContent).toContain("Data");
  });

  it("syncs stale data for an admin, and on a click", async () => {
    user.current = { name: "Alex", role: "admin" };
    await renderIndicator();
    expect(mutationCalls("sync.syncAll")).toEqual([{ service: "actual" }]);
    fireEvent.click(screen.getByTitle("Sync data"));
    expect(mutationCalls("simplefin.syncNow")).toHaveLength(1);
  });
});
