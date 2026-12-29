/** The first-run wizard asks how the household files, with nothing chosen for it. That the
 *  People step needs the answer, and that setup saves it, is in onboarding-wizard-smoke.test.tsx. */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FilingStatusQuestion } from "@/components/onboarding/filing-status-question";

const select = () =>
  screen.getByRole("combobox", { name: "Filing status on your tax return" });

describe("the wizard's filing status question", () => {
  it("offers every return status, none chosen", () => {
    render(<FilingStatusQuestion status={null} setStatus={() => {}} />);
    expect(select()).toHaveValue("");
    expect(
      Array.from(select().querySelectorAll("option")).map((o) => o.textContent),
    ).toEqual([
      "Choose…",
      "Married filing jointly",
      "Single",
      "Head of household",
      "Qualifying surviving spouse",
    ]);
  });

  it("gives the choice back, and none when it is cleared", () => {
    const setStatus = vi.fn();
    render(<FilingStatusQuestion status="HOH" setStatus={setStatus} />);
    fireEvent.change(select(), { target: { value: "Single" } });
    fireEvent.change(select(), { target: { value: "" } });
    expect(setStatus.mock.calls).toEqual([["Single"], [null]]);
  });
});
