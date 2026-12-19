import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { GlidePathMixEditor } from "@/components/growth/glide-path-mix-editor";
import { GrowthRatesSettings } from "@/components/growth/growth-rates-settings";
import { GrowthSettingsSection } from "@/components/growth/growth-settings-section";
import { mixDraft, mixDraftRows } from "@/components/growth/growth-draft";
import type {
  GrowthRates,
  SystemGlidePath,
} from "@/lib/config/growth-model.schema";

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
  const rates: GrowthRates = {
    source: "rule",
    line: [],
    retirementAge: 55,
    rule: {
      name: "Wealth Multiplier",
      url: "https://example.test/",
      startAge: 20,
      startRate: "0.100000",
      endRate: "0.055000",
    },
    usedBy: 2,
    centreSimulation: false,
    revision: "r",
  };
  const show = (path: SystemGlidePath) => {
    const onResetGlidePath = vi.fn();
    render(
      <GrowthSettingsSection
        rates={rates}
        glidePaths={[path]}
        admin
        pending={false}
        onSaveRates={() => Promise.resolve()}
        onResetRates={vi.fn()}
        onCentreSimulation={vi.fn()}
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

describe("GrowthRatesSettings", () => {
  const onRule: GrowthRates = {
    source: "rule",
    line: [
      { age: 0, rate: "0.100000" },
      { age: 21, rate: "0.098000" },
      { age: 22, rate: "0.055000" },
    ],
    retirementAge: 22,
    rule: {
      name: "Wealth Multiplier",
      url: "https://example.test/",
      startAge: 20,
      startRate: "0.100000",
      endRate: "0.055000",
    },
    usedBy: 2,
    centreSimulation: false,
    revision: "r",
  };
  const renderWith = (rates: GrowthRates, editable = true) => {
    const onSave = vi.fn(() => Promise.resolve());
    const onReset = vi.fn();
    render(
      <GrowthRatesSettings
        rates={rates}
        editable={editable}
        pending={false}
        onSave={onSave}
        onReset={onReset}
      />,
    );
    return { onSave, onReset };
  };

  it("on the rule: names Money Guy, whose line it shows and the profiles on it, with no reset", () => {
    renderWith(onRule);
    expect(screen.getByText("Money Guy").getAttribute("href")).toBe(
      "https://example.test/",
    );
    expect(
      screen.getByText(/sliding to 5\.5% at each profile's retirement age/),
    ).toBeTruthy();
    expect(screen.getByText(/retiring at 22/)).toBeTruthy();
    expect(screen.getByText("Used by 2 profiles")).toBeTruthy();
    expect(screen.queryByText("Use Money Guy rule")).toBeNull();
    expect(screen.getByText("0–20")).toBeTruthy();
    expect(screen.getByText("22+")).toBeTruthy();
  });

  it("an edited rate saves the whole line with the change, as a typed table", () => {
    const { onSave } = renderWith(onRule);
    fireEvent.click(screen.getByLabelText(/Growth rate from age 21/));
    const input = screen.getByLabelText("Growth rate from age 21");
    fireEvent.change(input, { target: { value: "9" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onSave).toHaveBeenCalledWith([
      { age: 0, rate: "0.100000" },
      { age: 21, rate: "0.09" },
      { age: 22, rate: "0.055000" },
    ]);
  });

  it("a typed negative rate saves negative", () => {
    const { onSave } = renderWith(onRule);
    fireEvent.click(screen.getByLabelText(/Growth rate from age 21/));
    const input = screen.getByLabelText("Growth rate from age 21");
    fireEvent.change(input, { target: { value: "-1" } });
    fireEvent.blur(input);
    expect(onSave).toHaveBeenCalledWith(
      expect.arrayContaining([{ age: 21, rate: "-0.01" }]),
    );
  });

  it("a deleted row saves the line without it, after a confirm", async () => {
    const { onSave } = renderWith({ ...onRule, source: "table" });
    fireEvent.click(screen.getAllByText("Delete")[1]!);
    fireEvent.click(screen.getByText("Confirm"));
    expect(onSave).toHaveBeenCalledWith([
      { age: 0, rate: "0.100000" },
      { age: 22, rate: "0.055000" },
    ]);
    await waitFor(() => expect(screen.getAllByText("Delete")).toHaveLength(3));
  });

  it("adds an age in order, and names a rate already in effect there", () => {
    const { onSave } = renderWith(onRule);
    fireEvent.click(screen.getByText("+ Age"));
    const [age, rate] = screen.getAllByRole("spinbutton");
    fireEvent.change(age!, { target: { value: "10" } });
    fireEvent.change(rate!, { target: { value: "10" } });
    fireEvent.click(screen.getByText("Add"));
    expect(screen.getByText(/Age 10 already gets 10\.00%/)).toBeTruthy();
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(rate!, { target: { value: "9.5" } });
    fireEvent.click(screen.getByText("Add"));
    expect(onSave).toHaveBeenCalledWith([
      { age: 0, rate: "0.100000" },
      { age: 10, rate: "0.095" },
      { age: 21, rate: "0.098000" },
      { age: 22, rate: "0.055000" },
    ]);
  });

  it("a typed table offers Use Money Guy rule; the last row can't be deleted", () => {
    const { onReset } = renderWith({
      ...onRule,
      source: "table",
      line: [{ age: 0, rate: "0.070000" }],
    });
    expect(screen.getByText(/A typed table, for every profile/)).toBeTruthy();
    expect(screen.queryByText("Delete")).toBeNull();
    fireEvent.click(screen.getByText("Use Money Guy rule"));
    expect(
      screen.getByText(
        "Put the growth rates back to the Money Guy rule for 2 profiles?",
      ),
    ).toBeTruthy();
    fireEvent.click(screen.getByText("Confirm"));
    expect(onReset).toHaveBeenCalled();
  });

  it("a viewer reads the line and edits nothing", () => {
    renderWith({ ...onRule, source: "table" }, false);
    expect(screen.queryByText("+ Age")).toBeNull();
    expect(screen.queryByText("Delete")).toBeNull();
    expect(screen.queryByText("Use Money Guy rule")).toBeNull();
    expect(screen.queryByLabelText(/Growth rate from age/)).toBeNull();
  });

  it("with no retirement age, says where to set one", () => {
    renderWith({ ...onRule, line: [], retirementAge: null });
    expect(screen.getByText(/Set a retirement age/)).toBeTruthy();
  });

  it("beside the table, the switch that centres the Simulation: an admin's, off while a write is pending", () => {
    const onCentreSimulation = vi.fn();
    const section = (admin: boolean, pending: boolean) => (
      <GrowthSettingsSection
        rates={onRule}
        glidePaths={[]}
        admin={admin}
        pending={pending}
        onSaveRates={() => Promise.resolve()}
        onResetRates={vi.fn()}
        onCentreSimulation={onCentreSimulation}
        onSaveGlidePath={vi.fn()}
        onResetGlidePath={vi.fn()}
      />
    );
    const view = render(section(true, false));
    const name = { name: "Centre the Simulation on my rate table" };
    const toggle = screen.getByRole("switch", name);
    expect(toggle).toHaveAttribute("aria-checked", "false");
    fireEvent.click(toggle);
    expect(onCentreSimulation).toHaveBeenCalledWith(true);
    view.rerender(section(false, false));
    expect(screen.getByRole("switch", name)).toBeDisabled();
    view.rerender(section(true, true));
    expect(screen.getByRole("switch", name)).toBeDisabled();
  });
});
