/**
 * Settings → General: the living-cost mapping and the household time zone
 * save through the admin-only settings write, so only an admin sees their
 * edit controls. Invented data only.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { resetTrpcMock, setQuery } from "./trpc-mock";
import { SK_HOUSEHOLD_TIMEZONE } from "@/lib/constants/settings-keys";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
const user = vi.hoisted(() => ({
  current: { name: "Alex", role: "admin", permissions: [] as string[] },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));

const { GeneralSettings } = await import("@/components/settings/general");
const { HouseholdSettings } = await import("@/components/settings/household");

beforeEach(() => {
  localStorage.clear();
  resetTrpcMock();
  setQuery("settings.appSettings.list", [
    { key: "living_cost_mapping", value: { Housing: ["Rent"] } },
    { key: SK_HOUSEHOLD_TIMEZONE, value: "America/Denver" },
  ]);
  user.current = { name: "Alex", role: "admin", permissions: [] };
});

const viewer = () => {
  user.current = { name: "Sam", role: "viewer", permissions: ["budget"] };
};

describe("Settings → General, Living Costs Mapping", () => {
  it("offers an admin its add, remove, reset and save", () => {
    render(<GeneralSettings />);
    expect(screen.getByRole("button", { name: "Save" })).toBeInTheDocument();
    expect(screen.getByTitle("Reset to defaults")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Remove Rent" })).toBeEnabled();
    expect(screen.getAllByText("+ Add").length).toBeGreaterThan(0);
  });

  it("shows a non-admin the mapping with no edit controls", () => {
    viewer();
    render(<GeneralSettings />);
    expect(screen.getByText("Rent")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByTitle("Reset to defaults")).toBeNull();
    expect(screen.queryByRole("button", { name: "Remove Rent" })).toBeNull();
    expect(screen.queryByText("+ Add")).toBeNull();
  });
});

describe("Settings → General, Household time zone", () => {
  it("offers an admin the zone picker", () => {
    render(<HouseholdSettings />);
    expect(
      screen.getByRole("combobox", { name: "Household time zone" }),
    ).toHaveValue("America/Denver");
  });

  it("shows a non-admin the zone as text", () => {
    viewer();
    render(<HouseholdSettings />);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByText("America/Denver")).toBeInTheDocument();
  });
});
