import { describe, expect, it } from "vitest";
import {
  snapshotResyncedToast,
  snapshotSavedToast,
} from "@/lib/config/snapshot-sync-labels";

const pushed = { pushed: true, accountsPushed: 1, notSent: [] };
const read = { pulled: 0 };

describe("snapshotSavedToast", () => {
  it("says nothing when nothing was sent, read or left out", () => {
    expect(snapshotSavedToast({ pushed: false }, read)).toBeNull();
    // Only cash or debt links: the push ran and had nothing to send.
    expect(
      snapshotSavedToast(
        { pushed: true, accountsPushed: 0, accountsSkipped: 0 },
        read,
      ),
    ).toBeNull();
  });

  it("says up to date only for accounts it skipped", () => {
    expect(
      snapshotSavedToast(
        { pushed: true, accountsPushed: 0, accountsSkipped: 2 },
        read,
      ),
    ).toEqual({
      variant: "success",
      duration: undefined,
      message: "Snapshot saved. Your budget app is already up to date.",
    });
  });

  it("names the part that wasn't sent, with its amount", () => {
    expect(
      snapshotSavedToast(
        { ...pushed, notSent: [{ label: "IRA (Sam)", amount: 20_000 }] },
        read,
      ),
    ).toEqual({
      variant: "info",
      duration: 15_000,
      message:
        "Snapshot saved. Pushed 1 account to your budget app. Not sent: IRA (Sam) ($20,000.00), which isn't linked.",
    });
  });

  it("names the links it couldn't read, and a read or push that failed", () => {
    const toast = snapshotSavedToast(
      { pushed: false, error: "no answer" },
      { pulled: 0, unclear: ["Old IRA"], error: "timed out." },
    );
    expect(toast?.variant).toBe("error");
    expect(toast?.message).toBe(
      "Snapshot saved. Budget app push failed: no answer. Budget app read failed: timed out. Not read from your budget app: Old IRA. Ledgr can't tell where that money belongs. In Settings → Integrations, remove all links of each account named here. Then link each owner's part again, to one budget account.",
    );
  });
});

describe("snapshotResyncedToast", () => {
  const counts = { posted: 1, cleaned: 0 };

  it("adds a line, and stays longer, only when a part was left out", () => {
    expect(snapshotResyncedToast({ ...counts, notSent: [] }, "YNAB")).toEqual([
      "Synced to YNAB — posted 1, cleaned 0.",
      undefined,
    ]);
    const notSent = [
      { label: "IRA (Sam)", amount: 20_000 },
      { label: "401k (Alex)", amount: 500 },
    ];
    expect(snapshotResyncedToast({ ...counts, notSent }, "Actual")).toEqual([
      "Synced to Actual — posted 1, cleaned 0. Not sent: IRA (Sam) ($20,000.00) and 401k (Alex) ($500.00), which aren't linked.",
      15_000,
    ]);
  });
});
