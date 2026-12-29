/**
 * With no retirement settings saved, the Profiles Retirement tab offers the
 * first save itself, and the Retirement page links there: no other page has a
 * form for it.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { screen, fireEvent, waitFor } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import {
  mutationCalls,
  resetTrpcMock,
  setMutationResult,
  setQuery,
} from "./trpc-mock";

let role: "admin" | "viewer" = "admin";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => "/retirement",
}));

// The page's plan input, ready: its queries are the engine's, not this test's.
vi.mock("@/lib/hooks/use-plan-engine-input", () => ({
  usePlanEngineInput: () => ({
    input: { selection: {}, decumulationDefaults: {} },
    ready: true,
    gate: [],
    ids: {
      contributionProfileId: null,
      salaryProfileId: null,
      retirementProfileId: null,
      snapshotId: null,
    },
  }),
}));
vi.mock("@/lib/hooks/use-debounced-value", () => ({
  useDebouncedValue: <T,>(v: T) => v,
}));

import { RetirementProfileTab } from "@/components/profiles/retirement/retirement-profile-tab";
import { RetirementContent } from "@/app/(dashboard)/retirement/retirement-content";

const person = (id: number, name: string, isPrimaryUser: boolean) => ({
  id,
  name,
  isPrimaryUser,
});

beforeEach(() => {
  resetTrpcMock();
  role = "admin";
  setQuery("projection.getProjectionMetadata", { result: null });
  setQuery("people.list", [
    person(1, "Sam", false),
    person(2, "Alex", true),
  ] as never);
});

describe("Retirement page with no retirement settings", () => {
  it("links to the tab that sets them up", () => {
    renderWithApp(<RetirementContent />, { role });
    expect(screen.queryByText(/in Settings/)).toBeNull();
    expect(
      screen.getByRole("link", { name: "Profiles → Retirement" }),
    ).toHaveAttribute("href", "/profiles?tab=retirement");
  });
});

describe("Profiles Retirement tab with no retirement settings", () => {
  const ui = () => <RetirementProfileTab locked={false} />;
  const fill = (label: RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

  it("saves the primary person's first settings", () => {
    renderWithApp(ui(), { role });
    expect(screen.queryByText(/in Settings to see/)).toBeNull();
    const create = screen.getByRole("button", {
      name: "Create retirement settings",
    });
    expect(create).toBeDisabled();
    fill(/Retirement age/, "62");
    fill(/Projection through age/, "93");
    expect(create).toBeEnabled();
    fireEvent.click(create);
    expect(mutationCalls("retirement.retirementSettings.upsert")).toEqual([
      {
        personId: 2,
        retirementAge: 62,
        endAge: 93,
        returnAfterRetirement: "0.07",
        annualInflation: "0.03",
      },
    ]);
  });

  it.each(["1500", "0"])("saves the Social Security typed: %s", (typed) => {
    renderWithApp(ui(), { role });
    expect(
      screen.getByLabelText(/Monthly benefit at full retirement age/),
    ).toHaveValue(null);
    fill(/Retirement age/, "62");
    fill(/Projection through age/, "93");
    fill(/Monthly benefit at full retirement age/, typed);
    fireEvent.click(
      screen.getByRole("button", { name: "Create retirement settings" }),
    );
    expect(mutationCalls("retirement.retirementSettings.upsert")).toEqual([
      expect.objectContaining({ socialSecurityPia: typed }),
    ]);
  });

  it("saves a typed Retirement budget into the profile the first save makes", async () => {
    setMutationResult("retirement.retirementSettings.upsert", { profileId: 7 });
    renderWithApp(ui(), { role });
    fill(/Retirement age/, "62");
    fill(/Projection through age/, "93");
    fill(/Retirement budget/, "48000");
    fireEvent.click(
      screen.getByRole("button", { name: "Create retirement settings" }),
    );
    await waitFor(() =>
      expect(mutationCalls("retirement.retirementProfiles.update")).toEqual([
        { id: 7, retirementBudgetAmount: 48000 },
      ]),
    );
  });

  it("says what a wrong age needs, and saves nothing", () => {
    renderWithApp(ui(), { role });
    fill(/Retirement age/, "62");
    fill(/Projection through age/, "60");
    fireEvent.click(
      screen.getByRole("button", { name: "Create retirement settings" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Projection through age must be above the retirement age",
    );
    expect(mutationCalls("retirement.retirementSettings.upsert")).toEqual([]);
  });

  it("says an admin sets it up", () => {
    role = "viewer";
    renderWithApp(ui(), { role });
    expect(screen.getByText(/An admin can set them up/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("asks for the household's people first", () => {
    setQuery("people.list", []);
    renderWithApp(ui(), { role });
    expect(screen.getByRole("link", { name: /People/ })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
