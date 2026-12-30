/** Settings → Access Control → Roles: the one Admin group, and who else has saved changes. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { RbacGroupsSettings } from "@/components/settings/rbac-groups";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";

const saveButton = () => screen.getByRole("button", { name: "Save" });

describe("RbacGroupsSettings", () => {
  beforeEach(() => {
    resetTrpcMock();
    setQuery("settings.rbacGroups.get", {
      adminGroup: "ledgr-admin",
      pastEditors: [],
    });
  });

  it("shows the Admin group, with nothing to save until it is changed", () => {
    render(<RbacGroupsSettings />);
    expect(screen.getByLabelText("Admin group")).toHaveValue("ledgr-admin");
    expect(saveButton()).toBeDisabled();
    expect(screen.queryByText("Who has saved changes")).toBeNull();
  });

  it("saves the group typed", async () => {
    render(<RbacGroupsSettings />);
    fireEvent.change(screen.getByLabelText("Admin group"), {
      target: { value: "owners" },
    });
    fireEvent.click(saveButton());
    await waitFor(() =>
      expect(mutationCalls("settings.rbacGroups.save")).toEqual([
        { adminGroup: "owners" },
      ]),
    );
  });

  it("names who else has saved changes", () => {
    setQuery("settings.rbacGroups.get", {
      adminGroup: "ledgr-admin",
      pastEditors: ["Ana Example", "Ben Example"],
    });
    render(<RbacGroupsSettings />);
    expect(screen.getByText("Who has saved changes")).toBeInTheDocument();
    expect(screen.getByText("Ana Example")).toBeInTheDocument();
    expect(screen.getByText("Ben Example")).toBeInTheDocument();
  });
});
