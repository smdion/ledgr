import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useSnapshotPick } from "@/app/(dashboard)/retirement/use-snapshot-pick";
import { SK_RETIREMENT_SNAPSHOT_ID } from "@/lib/constants/settings-keys";
import {
  mutationCalls,
  resetTrpcMock,
  setMutationResult,
  setQuery,
  utilsCalls,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

const savedPick = (value: unknown) =>
  setQuery("settings.appSettings.list", [
    { key: SK_RETIREMENT_SNAPSHOT_ID, value },
  ] as never);

describe("useSnapshotPick", () => {
  beforeEach(() => {
    resetTrpcMock();
    setMutationResult("settings.appSettings.upsert", {} as never);
  });

  it("tells a pick that can't be read from an id and from none", () => {
    for (const [value, unreadable] of [
      ["abc", true],
      [7, false],
      [null, false],
    ]) {
      savedPick(value);
      const { result, unmount } = renderHook(() => useSnapshotPick());
      expect(result.current.unreadable).toBe(unreadable);
      unmount();
    }
  });

  it("asks again for the runs the pick stopped, and only those, once it is saved", async () => {
    savedPick("abc");
    const { result } = renderHook(() => useSnapshotPick());
    act(() => result.current.setSnapshotId(null));
    await waitFor(() =>
      expect(utilsCalls("projection.invalidate")).toHaveLength(1),
    );
    expect(mutationCalls("settings.appSettings.upsert")).toEqual([
      { key: SK_RETIREMENT_SNAPSHOT_ID, value: null },
    ]);
    const [, filters] = utilsCalls("projection.invalidate")[0] as [
      undefined,
      { predicate: (query: { state: { status: string } }) => boolean },
    ];
    const refetched = ["error", "success", "pending"].filter((status) =>
      filters.predicate({ state: { status } }),
    );
    expect(refetched).toEqual(["error"]);
  });
});
