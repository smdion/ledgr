import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

// Smoke tests for src/components/settings/rbac-groups.tsx — RBAC group
// mapping settings tab. Zero prior coverage of src/components/settings/
// outside the integrations/ subfolder (already covered separately).
// Follows the leaf-component smoke pattern established in
// tests/components/networth-sections-smoke.test.tsx: mock tRPC directly
// with representative query/mutation shapes.

const mockData = {
  adminGroup: "ledgr-admin",
  isAdminCustom: false,
  permissions: [
    {
      permission: "scenario" as const,
      group: "ledgr-scenario",
      isCustom: false,
    },
    {
      permission: "portfolio" as const,
      group: "ledgr-portfolio",
      isCustom: false,
    },
    {
      permission: "budget" as const,
      group: "custom-budget-group",
      isCustom: true,
    },
  ],
};

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { RbacGroupsSettings } from "@/components/settings/rbac-groups";
import {
  PERMISSION_LABELS,
  PERMISSION_SCOPES,
} from "@/lib/config/display-labels";
import { PERMISSIONS } from "@/lib/config/permissions";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";

describe("RbacGroupsSettings smoke", () => {
  beforeEach(() => {
    resetTrpcMock();
    setQuery("settings.rbacGroups.get", mockData);
  });

  it("renders setup instructions and group mapping inputs", () => {
    render(<RbacGroupsSettings />);
    // The Authentik OIDC provider walkthrough moved to AuthSettings (Access
    // Control's own Authentik section) — see settings-auth-settings.test.tsx
    // — RbacGroupsSettings now only covers RBAC-specific setup.
    expect(screen.getByText("RBAC Group Setup")).toBeInTheDocument();
    expect(screen.getByText("Authentik Group Mapping")).toBeInTheDocument();
    expect(screen.getByDisplayValue("ledgr-admin")).toBeInTheDocument();
    expect(screen.getByDisplayValue("ledgr-scenario")).toBeInTheDocument();
  });

  it("names each permission as the notes that cite it do", () => {
    setQuery("settings.rbacGroups.get", {
      ...mockData,
      permissions: [
        ...mockData.permissions,
        {
          permission: "contributionProfile" as const,
          group: "ledgr-contribution-profile",
          isCustom: false,
        },
      ],
    });
    render(<RbacGroupsSettings />);
    const labels = [...document.querySelectorAll("label")].map(
      (el) => el.textContent,
    );
    expect(labels).toEqual(
      expect.arrayContaining(["Plan", "Budget", "Contribution Profile"]),
    );
  });

  it("lists every permission with what it allows, Sync included", () => {
    render(<RbacGroupsSettings />);
    const items = [...document.querySelectorAll("li strong")].map(
      (el) => el.textContent,
    );
    expect(items).toEqual(
      expect.arrayContaining(PERMISSIONS.map((p) => PERMISSION_LABELS[p])),
    );
    for (const permission of PERMISSIONS) {
      expect(
        screen.getByText(PERMISSION_SCOPES[permission], { exact: false }),
      ).toBeInTheDocument();
    }
    expect(items).toContain("Sync");
    expect(screen.queryByText("ContributionProfile")).not.toBeInTheDocument();
  });

  it("flags a permission row as custom when isCustom is true", () => {
    render(<RbacGroupsSettings />);
    expect(screen.getByText("custom")).toBeInTheDocument();
  });

  it("disables Save until a field is edited (dirty tracking)", () => {
    render(<RbacGroupsSettings />);
    const saveButton = screen.getByRole("button", { name: "Save" });
    expect(saveButton).toBeDisabled();

    const adminInput = screen.getByDisplayValue("ledgr-admin");
    fireEvent.change(adminInput, { target: { value: "custom-admins" } });
    expect(saveButton).not.toBeDisabled();
  });

  it("saves every group name in one call", async () => {
    render(<RbacGroupsSettings />);

    fireEvent.change(screen.getByDisplayValue("ledgr-admin"), {
      target: { value: "custom-admins" },
    });
    fireEvent.change(screen.getByDisplayValue("custom-budget-group"), {
      target: { value: "ledgr-budget" },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(mutationCalls("settings.rbacGroups.save")).toEqual([
        {
          adminGroup: "custom-admins",
          groups: {
            scenario: "ledgr-scenario",
            portfolio: "ledgr-portfolio",
            budget: "ledgr-budget",
          },
        },
      ]),
    );
  });

  it("resets all fields to defaults when Reset to Defaults is clicked", () => {
    render(<RbacGroupsSettings />);
    fireEvent.click(screen.getByRole("button", { name: "Reset to Defaults" }));
    expect(screen.getByDisplayValue("ledgr-admin")).toBeInTheDocument();
    expect(screen.getByDisplayValue("ledgr-budget")).toBeInTheDocument();
  });
});
