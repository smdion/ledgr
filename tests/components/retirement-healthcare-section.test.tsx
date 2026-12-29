/**
 * The IRMAA surcharge choice shows whether or not IRMAA awareness is on (the
 * surcharge is computed either way) and saves through the settings patch.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { HealthcareSection } from "@/components/retirement/sections/healthcare";
import { PLAN_EXCLUSIONS } from "@/lib/config/plan-exclusions";

vi.mock("@/components/ui/help-tip", () => ({ HelpTip: () => null }));
vi.mock("@/components/retirement/sections/settings-patch", () => ({
  buildSettingsPatch: (_s: unknown, patch: unknown) => patch,
}));

const renderWith = (settings: Record<string, unknown>) => {
  const mutate = vi.fn();
  render(
    <HealthcareSection
      settings={settings as never}
      upsertSettings={{ mutate } as never}
      isEditable={(() => true) as never}
    />,
  );
  return mutate;
};

describe("HealthcareSection — IRMAA surcharge", () => {
  it("shown while IRMAA awareness is off", () => {
    renderWith({ enableIrmaaAwareness: false });
    expect(screen.getByText("Medicare surcharge")).toBeInTheDocument();
  });

  it("in the budget by default; a click puts it on top", () => {
    const mutate = renderWith({ enableIrmaaAwareness: true });
    fireEvent.click(screen.getByText("In my budget"));
    expect(mutate).toHaveBeenCalledWith({ irmaaOnTopOfBudget: true });
  });

  it("shows on top when set", () => {
    renderWith({ enableIrmaaAwareness: true, irmaaOnTopOfBudget: true });
    expect(screen.getByText("On top of my budget")).toBeInTheDocument();
  });
});

describe("HealthcareSection — health insurance before 65", () => {
  it("has no marketplace check: the plan says it isn't priced", () => {
    // A stored switch from an earlier version stays unread.
    renderWith({ enableAcaAwareness: true, householdSize: 2 });
    expect(screen.queryByText(/ACA|Household Size/)).toBeNull();
    expect(
      PLAN_EXCLUSIONS.filter((line) =>
        line.startsWith("Health insurance before 65"),
      ),
    ).toHaveLength(1);
  });
});
