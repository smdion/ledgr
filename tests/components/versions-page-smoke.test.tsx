/**
 * Smoke test for the Versions page: the schedule,
 * retention, backup, reset, version list and preview work, and the create
 * dialog sends version.create.
 */
// The page mounted on a seeded baseline household, its queries answered by
// the router (tests/baseline/screen-mount.tsx); mutations are recorded by
// trpc-mock, not run.
import "../routers/setup-mocks";
import "../baseline/mocks";
import { describe, it, expect, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { seededPage } from "../baseline/screen-mount";
import {
  mutationCalls,
  queryRefetch,
  setQuery,
  setQueryState,
} from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../baseline/screen-mount")).screenTrpc(
    (await import("./trpc-mock")).trpc,
  ),
}));

const page = seededPage(
  "e2e-b",
  async () =>
    (await import("@/app/(dashboard)/versions/versions-content"))
      .VersionsContent,
);

describe("Versions page", () => {
  it("shows the schedule, backup and the empty version list", async () => {
    await page.mount();
    expect(screen.getByRole("heading", { name: "Versions" })).toBeTruthy();
    expect(screen.getByText("Auto Schedule")).toBeTruthy();
    expect(screen.getByText("Backup / Restore")).toBeTruthy();
    expect(screen.getByText("No versions yet")).toBeTruthy();
  });

  it("names a failed version list and offers Retry", async () => {
    await page.mount();
    setQueryState("version.list", { error: new Error("boom") });
    // Any state change redraws the page with the state above.
    fireEvent.click(screen.getByRole("button", { name: "Create Version" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.getByText("Couldn't load the versions. Try again."),
    ).toBeTruthy();
    expect(screen.queryByText("No versions yet")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(queryRefetch("version.list")).toHaveBeenCalled();
  });

  it("creates a version from the dialog", async () => {
    await page.mount();
    fireEvent.click(screen.getByRole("button", { name: "Create Version" }));
    fireEvent.change(
      screen.getByPlaceholderText("e.g. Before budget restructure"),
      { target: { value: "Before the move" } },
    );
    fireEvent.click(screen.getByRole("button", { name: "Create" }));
    expect(mutationCalls("version.create")).toEqual([
      { name: "Before the move", description: undefined },
    ]);
  });

  it("closes the create dialog on Escape, not on its backdrop", async () => {
    await page.mount();
    fireEvent.click(screen.getByRole("button", { name: "Create Version" }));
    fireEvent.click(screen.getByRole("presentation"));
    expect(screen.getByRole("dialog", { name: "Create Version" })).toBeTruthy();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: "Create Version" })).toBeNull();
  });

  it("saves the schedule and the retention count", async () => {
    await page.mount();
    fireEvent.change(screen.getByLabelText("Auto Schedule"), {
      target: { value: "weekly" },
    });
    expect(mutationCalls("version.setSchedule")).toEqual([
      { schedule: "weekly" },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Retention"), {
      target: { value: "12" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(mutationCalls("version.setRetention")).toEqual([{ count: 12 }]);
    expect(screen.queryByLabelText("Retention")).toBeNull();
  });

  it("clears all data only once the word is typed", async () => {
    await page.mount();
    fireEvent.click(
      screen.getByRole("button", { name: "Reset App — Clear All Data" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear All Data" }));
    expect(mutationCalls("version.resetAllData")).toEqual([]);
    fireEvent.change(screen.getByPlaceholderText("delete"), {
      target: { value: "delete" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Clear All Data" }));
    expect(mutationCalls("version.resetAllData")).toEqual([
      { confirmation: "delete" },
    ]);
  });

  it("previews a saved version's tables and rows", async () => {
    await page.mount();
    setQuery("version.list", [
      {
        id: 4,
        name: "Spring",
        description: null,
        versionType: "manual",
        tableCount: 2,
        totalRows: 3,
        sizeEstimateBytes: 2048,
        createdAt: "2026-02-01T12:00:00.000Z",
        createdBy: "test",
      },
    ]);
    setQuery("version.getById", {
      id: 4,
      name: "Spring",
      tables: [
        { tableName: "people", rowCount: 2 },
        { tableName: "jobs", rowCount: 1 },
      ],
    });
    setQuery("version.getPreview", {
      rowCount: 2,
      rows: [
        { id: 1, name: "Alex" },
        { id: 2, name: null },
      ],
    });
    // Any state change redraws the page with the answers above.
    fireEvent.click(screen.getByRole("button", { name: "Create Version" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByText("2.0 KB")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Preview" }));
    expect(
      screen.getByRole("heading", { name: "Preview: Spring" }),
    ).toBeTruthy();
    fireEvent.change(screen.getByLabelText("Table"), {
      target: { value: "people" },
    });
    expect(screen.getByText("Showing 2 of 2 rows")).toBeTruthy();
    expect(screen.getByRole("cell", { name: "Alex" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(
      screen.queryByRole("heading", { name: "Preview: Spring" }),
    ).toBeNull();
  });
});
