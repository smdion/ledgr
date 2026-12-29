/**
 * Smoke test for the Utilities page (v0.10.4 commit 5a): a utility's card
 * renders, and adding a month's reading sends utilities.upsertReading.
 */
// The page mounted on a seeded baseline household, its queries answered by
// the router (tests/baseline/screen-mount.tsx); mutations are recorded by
// trpc-mock, not run.
import "../routers/setup-mocks";
import "../baseline/mocks";
import { beforeEach, describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { seededPage } from "../baseline/screen-mount";
import { mutationCalls } from "./trpc-mock";
import { EDIT_LOCK_KEYS } from "@/components/ui/edit-lock-toggle";

const user = vi.hoisted(() => ({
  current: { name: "Alex", role: "admin", permissions: [] as string[] },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../baseline/screen-mount")).screenTrpc(
    (await import("./trpc-mock")).trpc,
  ),
}));

const page = seededPage(
  "e2e-b",
  async () =>
    (await import("@/app/(dashboard)/upkeep/utilities/utilities-content"))
      .UtilitiesContent,
);

// Each card's padlock is remembered in storage; every test starts locked.
beforeEach(() => {
  localStorage.clear();
  user.current = { name: "Alex", role: "admin", permissions: [] };
});

describe("Utilities page", () => {
  it("shows the empty state with no utility", async () => {
    await page.mount();
    expect(screen.getByRole("heading", { name: "Utilities" })).toBeTruthy();
    expect(screen.getByText("No utility data yet")).toBeTruthy();
  });

  it("adds a month's reading to a utility", async () => {
    // An invented gas service, written through the app's own procedure.
    await page.household().caller.utilities.upsertService({
      kind: "gas",
      providerName: "Example Gas Co",
      usageUnit: "ccf",
    });
    page.fresh();
    await page.mount();
    expect(screen.getByText("Gas — Example Gas Co")).toBeTruthy();
    // No bill entered yet: its cost is missing, not $0.
    expect(screen.queryByText("$0.00")).toBeNull();
    fireEvent.click(screen.getByTitle("Unlock to edit"));
    fireEvent.click(screen.getByRole("button", { name: "+ Add" }));
    fireEvent.change(screen.getByPlaceholderText("Cost"), {
      target: { value: "84.50" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mutationCalls("utilities.upsertReading")).toEqual([
      {
        serviceId: expect.any(Number),
        year: 2026,
        month: 1,
        cost: "84.50",
        usage: null,
        note: null,
      },
    ]);
  });

  it("opens a month's reading for editing from its month button", async () => {
    const caller = page.household().caller;
    await caller.utilities.upsertService({
      kind: "gas",
      providerName: "Example Gas Co",
      usageUnit: "ccf",
    });
    const [service] = await caller.utilities.listServices();
    await caller.utilities.upsertReading({
      serviceId: service!.id,
      year: 2026,
      month: 2,
      cost: "61.25",
      usage: "48",
    });
    page.fresh();
    await page.mount();
    expect(screen.queryByRole("button", { name: "Feb" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Unlock to edit" }));
    const lockKeys = Array.from({ length: localStorage.length }, (_, i) =>
      localStorage.key(i)!,
    ).filter((key) => /^ledgr:utility:\d+:locked$/.test(key));
    expect(lockKeys.map((key) => localStorage.getItem(key))).toEqual(["false"]);
    fireEvent.click(screen.getByRole("button", { name: "Feb" }));
    expect(screen.getByDisplayValue("61.25")).toBeTruthy();
    expect(screen.getByDisplayValue("48")).toBeTruthy();
  });

  it("offers a viewer no padlock or add", async () => {
    const caller = page.household().caller;
    await caller.utilities.upsertService({
      kind: "gas",
      providerName: "Example Gas Co",
      usageUnit: "ccf",
    });
    const [service] = await caller.utilities.listServices();
    // A padlock this browser left open doesn't unlock the card for a viewer.
    localStorage.setItem(
      EDIT_LOCK_KEYS.utilityEditLocked(service!.id),
      "false",
    );
    user.current = { name: "Alex", role: "viewer", permissions: [] };
    page.fresh();
    await page.mount();
    expect(screen.getByText("Gas — Example Gas Co")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Unlock to edit" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Lock editing" })).toBeNull();
    expect(screen.queryByRole("button", { name: "+ Add" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Feb" })).toBeNull();
  });
});
