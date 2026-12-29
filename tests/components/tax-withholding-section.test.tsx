/** The W-4 fields of a job: Step 3 is the year's credits, blank when none is claimed. */
import { describe, expect, it, vi } from "vitest";
import { fireEvent, screen } from "@testing-library/react";
import { renderWithApp } from "../helpers/render-with-app";
import { TaxWithholdingSection } from "@/components/paycheck/tax-withholding-section";

const STEP_3 = { name: /W-4 Step 3 credits a year/ };

function section(w4CreditsPerYear: number | undefined) {
  const onUpdateJob = vi.fn();
  renderWithApp(
    <TaxWithholdingSection
      job={{
        w4FilingStatus: "MFJ",
        w4Box2cChecked: false,
        w4CreditsPerYear,
        additionalFedWithholding: 0,
      }}
      onUpdateJob={onUpdateJob}
    />,
    { role: "admin" },
  );
  return onUpdateJob;
}

describe("TaxWithholdingSection, Step 3", () => {
  it("shows the year's amount", () => {
    section(4_400);
    expect(screen.getByRole("button", STEP_3)).toHaveTextContent("$4,400");
  });

  it("shows none claimed as a dash, and saves what is typed", () => {
    const onUpdateJob = section(undefined);
    const field = screen.getByRole("button", STEP_3);
    expect(field).toHaveTextContent("—");
    fireEvent.click(field);
    const box = screen.getByRole("spinbutton", STEP_3);
    fireEvent.change(box, { target: { value: "2200" } });
    fireEvent.keyDown(box, { key: "Enter" });
    expect(onUpdateJob).toHaveBeenCalledWith("w4CreditsPerYear", "2200");
  });
});
