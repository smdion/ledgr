/** The "re-added account" merge prompt in SimpleFIN settings. Invented accounts. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithApp, type AppUser } from "../helpers/render-with-app";
import * as trpcMock from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
let user: AppUser = { role: "admin" };
const confirmWithDiff = vi.fn(
  async (_message: string, _lines: string[], _label?: string) => true,
);
vi.mock("@/components/ui/confirm-dialog", () => ({
  confirmWithDiff: (message: string, lines: string[], label?: string) =>
    confirmWithDiff(message, lines, label),
}));

import {
  ReaddedAccountsNotice,
  ReaddedMergePrompt,
} from "@/components/settings/simplefin-readded-prompt";

const copy = { id: 5040, accountName: "Example 401(k) Plan (1111)" };

describe("ReaddedMergePrompt", () => {
  beforeEach(() => {
    trpcMock.resetTrpcMock();
    user = { role: "admin" };
    confirmWithDiff.mockClear();
    trpcMock.setQuery("simplefin.listReaddedAccounts", [
      {
        copyId: 5040,
        candidates: [
          {
            id: 10,
            accountName: "Example 401(k) Plan (1111)",
            exactName: true,
            linked: true,
            bothCounted: true,
          },
        ],
      },
    ]);
    trpcMock.holdMutation("simplefin.mergeReaddedAccount");
  });

  it("tells anyone the account may be counted twice, and where to go", () => {
    user = { role: "viewer" };
    const { container } = renderWithApp(
      <ReaddedAccountsNotice where="dashboard" />,
      user,
    );
    expect(container.textContent).toMatch(
      /may be one Ledgr already has\. .*counted twice\. See Settings → Integrations\.$/,
    );
    // The words name Integrations; the link opens its SimpleFIN section.
    expect(
      screen
        .getByRole("link", { name: "Settings → Integrations" })
        .getAttribute("href"),
    ).toBe("/settings?tab=integrations&section=simplefin");
  });

  it("shows no notice when nothing is offered", () => {
    trpcMock.setQuery("simplefin.listReaddedAccounts", []);
    const { container } = renderWithApp(
      <ReaddedAccountsNotice where="settings" />,
      user,
    );
    expect(container.textContent).toBe("");
  });

  it("offers the merge and sends it only after the confirm, which says it can't be undone", async () => {
    renderWithApp(<ReaddedMergePrompt account={copy} />, user);
    expect(screen.getByText(/Looks like a re-added account/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    await waitFor(() =>
      expect(trpcMock.mutationCalls("simplefin.mergeReaddedAccount")).toEqual([
        { copyId: 5040, keepId: 10 },
      ]),
    );
    const [message, lines] = confirmWithDiff.mock.calls[0]!;
    expect(message).toMatch(/can't be undone/);
    expect(lines.join(" ")).toMatch(/links/);
  });

  it("sends nothing when the confirm is cancelled", async () => {
    confirmWithDiff.mockResolvedValueOnce(false);
    renderWithApp(<ReaddedMergePrompt account={copy} />, user);
    fireEvent.click(screen.getByRole("button", { name: "Merge" }));
    await waitFor(() => expect(confirmWithDiff).toHaveBeenCalled());
    expect(trpcMock.mutationCalls("simplefin.mergeReaddedAccount")).toEqual([]);
  });

  it("shows nothing for an account with no candidate", () => {
    const { container } = renderWithApp(
      <ReaddedMergePrompt account={{ id: 1, accountName: "Checking" }} />,
      user,
    );
    expect(container.textContent).toBe("");
  });

  it("shows nothing to a viewer, even one with sync (the merge is admin-only)", () => {
    user = { role: "viewer", permissions: ["sync"] };
    const { container } = renderWithApp(
      <ReaddedMergePrompt account={copy} />,
      user,
    );
    expect(container.textContent).toBe("");
  });
});
