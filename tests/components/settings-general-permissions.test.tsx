/**
 * Settings → General: the household time zone saves through the admin-only
 * settings write, so only an admin sees its edit control, and a saved section
 * this version doesn't have opens People. Invented data only.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { resetTrpcMock, setQuery } from "./trpc-mock";
import {
  SK_HOUSEHOLD_TIMEZONE,
  SK_SETTINGS_GENERAL_SECTION,
} from "@/lib/constants/settings-keys";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/components/settings/people", () => ({
  PeopleSettings: () => <div data-testid="people" />,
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
    { key: SK_HOUSEHOLD_TIMEZONE, value: "America/Denver" },
  ]);
  user.current = { name: "Alex", role: "admin", permissions: [] };
});

const viewer = () => {
  user.current = { name: "Sam", role: "viewer", permissions: ["budget"] };
};

describe("Settings → General, the saved section", () => {
  const openWith = (section: string) => {
    setQuery("settings.appSettings.list", [
      { key: SK_SETTINGS_GENERAL_SECTION, value: section },
    ]);
    render(<GeneralSettings />);
    return screen.getByTestId("people").parentElement;
  };

  it("opens People when the saved section no longer exists", () => {
    expect(openWith("livingCosts")).not.toHaveClass("hidden");
  });

  it("opens the saved section when it exists", () => {
    expect(openWith("retirement")).toHaveClass("hidden");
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
