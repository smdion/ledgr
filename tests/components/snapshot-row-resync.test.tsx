/** The snapshot history's Resync button says what a resync left out. */
import { describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
} from "@testing-library/react";
import { SnapshotRowActions } from "@/app/(dashboard)/portfolio/snapshot-rows";
import { useToasts } from "@/lib/hooks/use-toast";

vi.mock("@/lib/context/user-context", () => ({
  useUser: () => ({}),
  hasPermission: () => true,
}));

type Props = Parameters<typeof SnapshotRowActions>[0];

describe("SnapshotRowActions resync", () => {
  it("names the part that wasn't sent", async () => {
    const mutateAsync = vi.fn().mockResolvedValue({
      posted: 1,
      cleaned: 1,
      notSent: [{ label: "IRA (Sam)", amount: 20_000 }],
    });
    const { result } = renderHook(() => useToasts());
    render(
      <table>
        <tbody>
          <tr>
            <SnapshotRowActions
              canEdit
              isLatest
              deleteSnapshot={{} as Props["deleteSnapshot"]}
              resyncPush={{ isPending: false, mutateAsync } as never}
              snap={{ id: 1, snapshotDate: "2026-01-01" } as Props["snap"]}
            />
          </tr>
        </tbody>
      </table>,
    );
    fireEvent.click(screen.getByRole("button", { name: "Resync" }));
    await waitFor(() =>
      expect(result.current.toasts.map((t) => t.message)).toContain(
        "Synced to your budget app — posted 1, cleaned 1. Not sent: IRA (Sam) ($20,000.00), which isn't linked.",
      ),
    );
  });
});
