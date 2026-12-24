import { describe, it, expect } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { SettingRow } from "@/components/ui/setting-chip";

describe("SettingRow", () => {
  it("is a group named by its label, holding its chips", () => {
    render(
      <SettingRow label="Spending">
        <span>Fixed</span>
      </SettingRow>,
    );
    const row = screen.getByRole("group", { name: "Spending" });
    expect(within(row).getByText("Fixed")).toBeInTheDocument();
  });
});
