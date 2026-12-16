/**
 * With no retirement settings saved, the Profiles Retirement tab offers the
 * first save itself, and the Retirement page links there: no other page has a
 * form for it.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { mutationCalls, resetTrpcMock, setQuery } from "./trpc-mock";

let role: "admin" | "viewer" = "admin";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => ({ name: "Alex", role, permissions: [] }),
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
    render(<RetirementContent />);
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
    render(ui());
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

  it("saves the Social Security typed", () => {
    render(ui());
    fill(/Retirement age/, "62");
    fill(/Projection through age/, "93");
    fill(/Monthly Social Security/, "1500");
    fireEvent.click(
      screen.getByRole("button", { name: "Create retirement settings" }),
    );
    expect(mutationCalls("retirement.retirementSettings.upsert")).toEqual([
      expect.objectContaining({ socialSecurityMonthly: "1500" }),
    ]);
  });

  it("says an admin sets it up", () => {
    role = "viewer";
    render(ui());
    expect(screen.getByText(/An admin can set them up/)).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("asks for the household's people first", () => {
    setQuery("people.list", []);
    render(ui());
    expect(screen.getByRole("link", { name: /People/ })).toBeTruthy();
    expect(screen.queryByRole("button")).toBeNull();
  });
});
