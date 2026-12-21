/**
 * The Versions page shows each action only to someone its procedure lets
 * through (RULES § Permission & Security Gates rule 1): create, restore,
 * delete, preview, the backup's download and import, the schedule and
 * retention saves and the banner's dismiss need `version` (versionProcedure
 * and the versions routes' gate); clearing all data needs an admin
 * (adminProcedure). Someone without `version` still sees what they may read.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import { UserProvider } from "@/lib/context/user-context";
import type { Permission } from "@/lib/config/permissions";
import { resetTrpcMock, setQuery } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { VersionsContent } from "@/app/(dashboard)/versions/versions-content";

type Person = {
  name: string;
  role: "admin" | "viewer";
  permissions: Permission[];
};

const admin: Person = { name: "Alex", role: "admin", permissions: [] };
const versionHolder: Person = {
  name: "Sam",
  role: "viewer",
  permissions: ["version"],
};
const viewer: Person = { name: "Sam", role: "viewer", permissions: ["budget"] };
// The user a demo-only server signs everyone in as (dashboard layout).
const demo: Person = { name: "Demo User", role: "viewer", permissions: [] };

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

const renderAs = (user: Person) =>
  render(
    <UserProvider user={user}>
      <VersionsContent />
    </UserProvider>,
  );

const button = (name: string) => screen.queryByRole("button", { name });
const VERSION_ACTIONS = [
  "Create Version",
  "Download Backup",
  "Import Backup",
  "Preview",
  "Restore",
  "Delete",
  "Edit",
  "Dismiss",
];
const ADMIN_ACTION = "Reset App — Clear All Data";

describe("Versions page actions by permission", () => {
  it("an admin sees every action", () => {
    renderAs(admin);
    for (const name of [...VERSION_ACTIONS, ADMIN_ACTION])
      expect(button(name), name).not.toBeNull();
    expect(screen.getByLabelText("Auto Schedule")).toBeEnabled();
  });

  it("a `version` holder sees every action but clearing all data", () => {
    renderAs(versionHolder);
    for (const name of VERSION_ACTIONS)
      expect(button(name), name).not.toBeNull();
    expect(screen.getByLabelText("Auto Schedule")).toBeEnabled();
    expect(button(ADMIN_ACTION)).toBeNull();
  });

  const people = [
    ["an admin", admin, true],
    ["a `version` holder", versionHolder, true],
    ["a viewer without `version`", viewer, false],
    ["a demo", demo, false],
  ] as const;

  for (const [who, user, canManage] of people) {
    it(`${who} reads wording that names only what they have`, () => {
      setQuery("version.list", []);
      renderAs(user);
      const emptyHint = screen.queryByText(/Create a manual version/);
      const bannerHint = screen.queryByText(/use Import Backup above/);
      if (canManage) {
        expect(emptyHint).not.toBeNull();
        expect(bannerHint).not.toBeNull();
      } else {
        expect(emptyHint).toBeNull();
        expect(bannerHint).toBeNull();
        expect(
          screen.getByText("The next automatic version will appear here."),
        ).toBeInTheDocument();
        expect(
          screen.getByText(
            "To go back to it, ask someone who can import backups.",
          ),
        ).toBeInTheDocument();
      }
    });
  }

  for (const [who, user] of [
    ["a viewer without `version`", viewer],
    ["a demo", demo],
  ] as const) {
    it(`${who} reads the versions, schedule and retention, with no action`, () => {
      renderAs(user);
      for (const name of [...VERSION_ACTIONS, ADMIN_ACTION])
        expect(button(name), name).toBeNull();
      expect(screen.getByText("Spring")).toBeInTheDocument();
      expect(screen.getByLabelText("Auto Schedule")).toHaveValue("weekly");
      expect(screen.getByLabelText("Auto Schedule")).toBeDisabled();
      expect(screen.getByText("12")).toBeInTheDocument();
      expect(screen.getByText("Upgrade complete")).toBeInTheDocument();
    });
  }
});
