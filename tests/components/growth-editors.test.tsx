import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { GlidePathMixEditor } from "@/components/growth/glide-path-mix-editor";
import { GrowthSettingsSection } from "@/components/growth/growth-settings-section";
import { mixDraft, mixDraftRows } from "@/components/growth/growth-draft";
import type { SystemGlidePath } from "@/lib/config/growth-model.schema";

vi.mock("@/components/ui/help-tip", () => ({
  HelpTip: ({ text }: { text: string }) => <span>{text}</span>,
}));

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

  it("starts a class a full row leaves out at 0, and one a short row leaves out empty", () => {
    const three = [...assetClasses, { id: 3, name: "Cash", isActive: true }];
    expect(mixDraft(rows, three)[0]?.cells[3]).toBe("0");
    const short = [{ age: 30, allocations: [{ assetClassId: 1, share: 0.9 }] }];
    expect(mixDraft(short, three)[0]?.cells[3]).toBe("");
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

  it("asks before it goes back, and says to what and for how many profiles", () => {
    const onGoBack = vi.fn();
    render(
      <GlidePathMixEditor
        title="Balanced glide path"
        assetClasses={assetClasses}
        rows={rows}
        editable
        usedBy={2}
        goBack={{ to: "Vanguard's mix", onGoBack }}
        onSave={vi.fn()}
        pending={false}
      />,
    );
    fireEvent.click(screen.getByText("Go back to Vanguard's mix"));
    expect(onGoBack).not.toHaveBeenCalled();
    expect(
      screen.getByText(
        "Put Balanced glide path back to Vanguard's mix for 2 profiles?",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByText("Confirm"));
    expect(onGoBack).toHaveBeenCalledOnce();
  });

  it("offers no way back without a profile count, and holds Confirm while a save is pending", () => {
    const props = {
      title: "Balanced glide path",
      assetClasses,
      rows,
      editable: true,
      goBack: { to: "Vanguard's mix", onGoBack: vi.fn() },
      onSave: vi.fn(),
    };
    const { rerender } = render(
      <GlidePathMixEditor {...props} pending={false} />,
    );
    expect(screen.queryByText(/Go back/)).toBeNull();
    rerender(<GlidePathMixEditor {...props} usedBy={1} pending={false} />);
    fireEvent.click(screen.getByText("Go back to Vanguard's mix"));
    rerender(<GlidePathMixEditor {...props} usedBy={1} pending />);
    expect(screen.getByText("Confirm").closest("button")).toBeDisabled();
  });
});

describe("the built-in mixes in Settings", () => {
  const source = {
    publisher: "John C. Bogle",
    product: "invented rule",
    document: "Example Book",
    date: "January 2010",
    url: "https://example.test/book",
    note: "A rough guide.",
  };
  const fewer: SystemGlidePath = {
    key: "conservative",
    assetClasses,
    rows,
    mixIssue: "none",
    usedBy: 2,
    isOwnVersion: false,
    published: { shortName: "Bogle's rule", source },
    retirementAge: 55,
    limitedAges: { from: 58, to: 69 },
    revision: "r",
  };
  const show = (path: SystemGlidePath) => {
    const onResetGlidePath = vi.fn();
    render(
      <GrowthSettingsSection
        glidePaths={[path]}
        admin
        pending={false}
        onSaveGlidePath={vi.fn()}
        onResetGlidePath={onResetGlidePath}
      />,
    );
    return onResetGlidePath;
  };

  it("names the source with its date and link, whose line it shows and where the limit applies", () => {
    show(fewer);
    const link = screen.getByRole("link", { name: "Example Book" });
    expect(link).toHaveAttribute("href", "https://example.test/book");
    expect(link.parentElement).toHaveTextContent(
      "Source: John C. Bogle, invented rule. Example Book, January 2010. A rough guide.",
    );
    expect(
      screen.getByText(/^Shown for your active profile/),
    ).toHaveTextContent(
      "Shown for your active profile, retiring at 55. Each profile's mix follows its own retirement age.",
    );
    expect(screen.getByText(/^From age 58 to 69/)).toHaveTextContent(
      "From age 58 to 69, Bogle's rule would hold more stocks than Balanced, so this mix holds the same share of stocks as Balanced.",
    );
    expect(screen.queryByText(/Go back/)).toBeNull();
    fireEvent.click(screen.getByLabelText("Edit Fewer stocks glide path"));
    expect(
      screen.getByText(/^Saving makes this your own version/),
    ).toBeTruthy();
  });

  it("the household's own version names no source and goes back to the rule by its name", () => {
    const goBack = show({ ...fewer, isOwnVersion: true, limitedAges: null });
    expect(screen.getByText(/^Your own version/)).toBeTruthy();
    expect(screen.queryByText(/Source:/)).toBeNull();
    expect(screen.queryByText(/retiring at 55\. Each/)).toBeNull();
    fireEvent.click(screen.getByText("Go back to Bogle's rule"));
    fireEvent.click(screen.getByText("Confirm"));
    expect(goBack).toHaveBeenCalledWith("conservative");
  });
});
