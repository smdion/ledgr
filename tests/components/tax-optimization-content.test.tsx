import { describe, it, expect, vi, afterEach } from "vitest";
import { screen } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import { resetTrpcMock, setQuery } from "./trpc-mock";

// The page's queries go through the shared tRPC mock; its tools and the
// Profile settings band are stubbed (their own tests cover them).
vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));
vi.mock("@/lib/context/scenario-context", () => ({
  useScenario: () => ({ viewMode: "projected" }),
}));
vi.mock("@/lib/hooks/use-active-retirement-profile", () => ({
  useActiveRetirementProfile: () => [null, vi.fn()],
}));
vi.mock("@/lib/hooks/use-effective-profile-id", () => ({
  useEffectiveProfileId: () => ({ profileId: null }),
}));
vi.mock("@/components/retirement/profile-settings-band", () => ({
  ProfileSettingsBand: () => null,
}));
vi.mock("@/components/tax-optimization/roth-explorer", () => ({
  RothExplorer: () => null,
}));
vi.mock("@/components/tax-optimization/withdrawal-comparison", () => ({
  WithdrawalComparison: () => null,
}));
vi.mock("@/components/tax-optimization/irmaa-cliff-alert", () => ({
  IrmaaCliffAlert: () => null,
}));

import { TaxOptimizationContent } from "@/app/(dashboard)/tax-optimization/tax-optimization-content";

afterEach(() => {
  resetTrpcMock();
});

describe("TaxOptimizationContent", () => {
  it("shows what the page's projection left out, once", () => {
    setQuery("retirement.retirementProfiles.list", []);
    setQuery("projection.getProjectionMetadata", {
      result: null,
      settings: {},
      perPersonSettings: [],
    });
    setQuery("projection.computeTaxProjection", {
      rows: [{ year: 2050, age: 65 }],
      meta: { bracketsThroughYear: 2026 },
      notes: ["A tax note"],
    });
    renderWithApp(<TaxOptimizationContent />, { role: "admin" });
    expect(screen.getAllByText("A tax note")).toHaveLength(1);
  });
});
