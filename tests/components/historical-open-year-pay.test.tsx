/** The Historical page's card for the pay of past years that aren't finalized, on invented people. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@/components/ui/tooltip";
import { OpenYearPay } from "@/components/historical/pay-cells";
import { UserProvider } from "@/lib/context/user-context";

const onSavePay = vi.fn();
beforeEach(() => onSavePay.mockClear());

function card(role: "admin" | "viewer") {
  render(
    <UserProvider user={{ name: "Alex", role, permissions: [] }}>
      <TooltipProvider>
        <OpenYearPay
          years={[
            { year: 2025, salaryDetails: { Alex: { base: 90_000, bonus: 0 } } },
          ]}
          personIdByName={{ Alex: 1, Sam: 2 }}
          onSavePay={onSavePay}
          isSaving={false}
          notes={{}}
          onUpsertNote={vi.fn()}
        />
      </TooltipProvider>
    </UserProvider>,
  );
}

describe("OpenYearPay", () => {
  it("shows each person's recorded pay, and a dash where none is", () => {
    card("admin");
    expect(
      screen.getAllByRole("columnheader").map((th) => th.textContent),
    ).toEqual([
      "Year",
      "Alex, salary",
      "Sam, salary",
      "Alex, bonus",
      "Sam, bonus",
    ]);
    const cells = screen.getAllByTitle("Double-click to edit");
    expect(
      cells.map((cell) => cell.querySelector("span span")?.textContent),
    ).toEqual(["$90,000.00", "—", "$0.00", "—"]);
  });

  it("saves an entered $0 salary for that person and year", () => {
    card("admin");
    fireEvent.doubleClick(screen.getAllByTitle("Double-click to edit")[1]!);
    const input = screen.getByRole("spinbutton");
    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.blur(input);
    expect(onSavePay).toHaveBeenCalledExactlyOnceWith(2, 2025, { salary: 0 });
  });

  it("is hidden from someone who can't save pay", () => {
    card("viewer");
    expect(screen.queryByText("2025")).toBeNull();
  });
});
