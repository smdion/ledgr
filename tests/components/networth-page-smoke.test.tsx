/**
 * Smoke test for the Net worth (Trends) page (v0.10.4 commit 5a): net
 * worth, its location and composition render, and editing cash sends
 * settings.appSettings.upsert.
 */
// The page mounted on a seeded baseline household, its queries answered by
// the router (tests/baseline/screen-mount.tsx); mutations are recorded by
// trpc-mock, not run.
import "../routers/setup-mocks";
import "../baseline/mocks";
import { beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, screen, within } from "@testing-library/react";
import { seededPage } from "../baseline/screen-mount";
import { mutationCalls } from "./trpc-mock";

const user = vi.hoisted(() => ({
  current: { name: "Alex", role: "admin" },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));
beforeEach(() => {
  user.current = { name: "Alex", role: "admin" };
});

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../baseline/screen-mount")).screenTrpc(
    (await import("./trpc-mock")).trpc,
  ),
}));

const page = seededPage(
  "e2e-b",
  async () =>
    (await import("@/app/(dashboard)/networth/networth-content"))
      .NetWorthContent,
);

const noSnapshotPage = seededPage(
  "ws-h3v",
  async () =>
    (await import("@/app/(dashboard)/networth/networth-content"))
      .NetWorthContent,
);

describe("Net worth page with no portfolio snapshot", () => {
  it("notes the missing snapshot on today's cards and keeps the FI target", async () => {
    await noSnapshotPage.mount();
    expect(screen.getByRole("heading", { name: "Trends" })).toBeTruthy();
    // The hero, the four cards of today's figures, and FI's two snapshot rows.
    expect(screen.getAllByText("No portfolio snapshot yet.")).toHaveLength(7);
    // Each of today's four cards keeps its title and holds only the note.
    for (const title of [
      "Net Worth Allocation",
      "Net Worth Composition",
      "Assets & Liabilities",
      "Key Metrics",
    ]) {
      const heading = screen.getByRole("heading", { name: title });
      const note = screen
        .getAllByText("No portfolio snapshot yet.")
        .find((n) => n.closest("[class*=rounded]")?.contains(heading));
      expect(note, title).toBeTruthy();
    }
    expect(screen.getByText("Financial Independence")).toBeTruthy();
    expect(screen.getAllByText("$2,250,000.00").length).toBeGreaterThan(0);
  });
});

describe("Net worth page", () => {
  it("shows net worth, its location and composition", async () => {
    await page.mount();
    expect(screen.getByRole("heading", { name: "Trends" })).toBeTruthy();
    expect(screen.getAllByText("$881,603.86").length).toBeGreaterThan(0);
    expect(screen.getByText("Net Worth Composition")).toBeTruthy();
    expect(screen.getByText("Financial Independence")).toBeTruthy();
  });

  it("saves an edited cash balance", async () => {
    await page.mount();
    const cash = screen
      .getAllByTitle("Click to edit")
      .find((el) => el.textContent?.includes("$40,000.00"))!;
    fireEvent.click(cash);
    const input = screen.getByDisplayValue("40000");
    fireEvent.change(input, { target: { value: "45000" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(mutationCalls("settings.appSettings.upsert")).toEqual([
      { key: "current_cash", value: 45000 },
    ]);
  });

  it("shows a viewer cash as text, with no edit button", async () => {
    user.current = { name: "Alex", role: "viewer" };
    await page.mount();
    expect(screen.getAllByText("$40,000.00").length).toBeGreaterThan(0);
    expect(
      screen
        .queryAllByTitle("Click to edit")
        .filter((el) => el.textContent?.includes("$40,000.00")),
    ).toEqual([]);
    const otherDebts = screen
      .getByText("Other debts, not itemized")
      .closest("div")!;
    expect(within(otherDebts).queryByTitle("Click to edit")).toBeNull();
  });
});
