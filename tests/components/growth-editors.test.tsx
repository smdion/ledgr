import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GlidePathMixEditor } from "@/components/growth/glide-path-mix-editor";
import { GrowthRatesEditor } from "@/components/growth/growth-rates-editor";
import {
  mixDraft,
  mixDraftRows,
  rateDraft,
  rateDraftRows,
} from "@/components/growth/growth-draft";

const assetClasses = [
  { id: 1, name: "Stocks", isActive: true },
  { id: 2, name: "Bonds", isActive: true },
];
const rows = [
  {
    age: 30,
    allocations: [
      { assetClassId: 1, share: 0.9 },
      { assetClassId: 2, share: 0.1 },
    ],
  },
];

describe("growth drafts", () => {
  it("turns stored shares into whole percents and back", () => {
    const draft = mixDraft(rows, assetClasses);
    expect(draft[0]?.cells).toEqual({ 1: "90", 2: "10" });
    expect(mixDraftRows(draft, assetClasses)).toEqual({ rows });
  });

  it("saves an unchanged edit as the stored six-decimal values", () => {
    const thirds = [
      {
        age: 30,
        allocations: [
          { assetClassId: 1, share: 0.333333 },
          { assetClassId: 2, share: 0.666667 },
        ],
      },
    ];
    expect(mixDraftRows(mixDraft(thirds, assetClasses), assetClasses)).toEqual({
      rows: thirds,
    });
    expect(rateDraftRows(rateDraft([{ age: 20, rate: "0.123456" }]))).toEqual({
      rows: [{ age: 20, rate: "0.123456" }],
    });
  });

  it("treats a cleared cell as a problem, never 0%", () => {
    const draft = mixDraft(rows, assetClasses);
    draft[0]!.cells[2] = "";
    expect(mixDraftRows(draft, assetClasses)).toEqual({
      problem: "Age 30: fill in Bonds.",
    });
  });

  it("names a row that is off 100%", () => {
    const draft = mixDraft(rows, assetClasses);
    draft[0]!.cells[2] = "20";
    expect(mixDraftRows(draft, assetClasses)).toEqual({
      problem: "Age 30 adds up to 110%, not 100%.",
    });
  });

  it("treats a cleared rate as a problem", () => {
    expect(rateDraftRows([{ id: 0, age: "20", percent: "" }])).toEqual({
      problem: "Age 20: fill in the rate.",
    });
    expect(rateDraftRows([{ id: 0, age: "20", percent: "7" }])).toEqual({
      rows: [{ age: 20, rate: "0.07" }],
    });
  });
});

describe("GlidePathMixEditor", () => {
  it("saves nothing while a cell is cleared", () => {
    const onSave = vi.fn();
    render(
      <GlidePathMixEditor
        title="Moderate glide path"
        assetClasses={assetClasses}
        rows={rows}
        editable
        usedBy={2}
        isShipped={false}
        onReset={vi.fn()}
        onSave={onSave}
        pending={false}
      />,
    );
    expect(screen.getByText("Used by 2 profiles")).toBeTruthy();
    fireEvent.click(screen.getByText("Edit"));
    fireEvent.change(
      screen.getByLabelText("Moderate glide path, age 30, Bonds (%)"),
      { target: { value: "" } },
    );
    fireEvent.click(screen.getByText("Save"));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByRole("alert").textContent).toBe(
      "Age 30: fill in Bonds.",
    );
  });

  it("asks before it resets and says how many profiles it reaches", () => {
    const onReset = vi.fn();
    render(
      <GlidePathMixEditor
        title="Moderate glide path"
        assetClasses={assetClasses}
        rows={rows}
        editable
        usedBy={2}
        isShipped={false}
        onReset={onReset}
        onSave={vi.fn()}
        pending={false}
      />,
    );
    fireEvent.click(screen.getByText("Reset to shipped"));
    expect(onReset).not.toHaveBeenCalled();
    expect(screen.getByText(/for 2 profiles/)).toBeTruthy();
    fireEvent.click(screen.getByText("Confirm"));
    expect(onReset).toHaveBeenCalledOnce();
  });
});

describe("GrowthRatesEditor", () => {
  it("names the source and the profiles that use the table", () => {
    render(
      <GrowthRatesEditor
        rates={{
          rows: [{ age: 20, rate: "0.1" }],
          shippedRows: [{ age: 20, rate: "0.1" }],
          usedBy: 1,
          isShipped: true,
          source: { name: "Wealth Multiplier", url: "https://example.test/" },
          revision: "r",
        }}
        editable
        pending={false}
        onSave={vi.fn()}
        onReset={vi.fn()}
      />,
    );
    expect(screen.getByText("Wealth Multiplier")).toBeTruthy();
    expect(screen.getByText("Used by 1 profile")).toBeTruthy();
    expect(
      (screen.getByText("Reset to shipped") as HTMLButtonElement).disabled,
    ).toBe(true);
  });
});
