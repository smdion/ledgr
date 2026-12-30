/**
 * The Versions page shows its actions only to an admin, the only one their procedures and
 * routes let through (RULES § Security 1). A viewer still sees what they may read.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import { resetTrpcMock, setQuery } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { VersionsContent } from "@/app/(dashboard)/versions/versions-content";

/** Everyone on a demo-only server is a viewer too (dashboard layout). */
type Role = "admin" | "viewer";

beforeEach(() => {
  resetTrpcMock();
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
  setQuery("version.getSchedule", { schedule: "weekly", cronExpression: null });
  setQuery("version.getRetention", { retentionCount: 12 });
  setQuery("version.getUpgradeBanner", {
    backupPath: "/backups/pre-upgrade.json",
  });
});

const renderAs = (role: Role) => renderWithApp(<VersionsContent />, { role });

const button = (name: string) => screen.queryByRole("button", { name });
const ACTIONS = [
  "Create Version",
  "Download Backup",
  "Import Backup",
  "Preview",
  "Restore",
  "Delete",
  "Edit",
  "Dismiss",
  "Reset App — Clear All Data",
];

describe("Versions page actions by role", () => {
  it("an admin sees every action", () => {
    renderAs("admin");
    for (const name of ACTIONS) expect(button(name), name).not.toBeNull();
    expect(screen.getByLabelText("Auto Schedule")).toBeEnabled();
  });

  for (const role of ["admin", "viewer"] as const) {
    it(`${role}: the wording names only what they have`, () => {
      setQuery("version.list", []);
      renderAs(role);
      const emptyHint = screen.queryByText(/Create a manual version/);
      const bannerHint = screen.queryByText(/use Import Backup above/);
      if (role === "admin") {
        expect(emptyHint).not.toBeNull();
        expect(bannerHint).not.toBeNull();
      } else {
        expect(emptyHint).toBeNull();
        expect(bannerHint).toBeNull();
        expect(
          screen.getByText("The next automatic version will appear here."),
        ).toBeInTheDocument();
        expect(
          screen.getByText("To go back to it, ask an admin to import it."),
        ).toBeInTheDocument();
      }
    });
  }

  it("a viewer reads the versions, schedule and retention, with no action", () => {
    renderAs("viewer");
    for (const name of ACTIONS) expect(button(name), name).toBeNull();
    expect(screen.getByText("Spring")).toBeInTheDocument();
    expect(screen.getByLabelText("Auto Schedule")).toHaveValue("weekly");
    expect(screen.getByLabelText("Auto Schedule")).toBeDisabled();
    expect(screen.getByText("12")).toBeInTheDocument();
    expect(screen.getByText("Upgrade complete")).toBeInTheDocument();
  });
});
