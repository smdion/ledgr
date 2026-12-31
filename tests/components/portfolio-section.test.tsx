import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import type { PreviewData } from "@/components/settings/integrations-types";
import { mutationCalls, resetTrpcMock, setMutationResult } from "./trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("./trpc-mock")).trpc,
}));

import { PortfolioSection } from "@/components/settings/integrations/portfolio-section";

beforeEach(() => {
  resetTrpcMock();
  setMutationResult("sync.updateAccountMappings", { ok: true, notes: [] });
});

// Regression test for a live bug: two people sharing the same
// performanceAccountId (e.g. both have an IRA at the same institution) —
// the server (sync/preview.ts's portfolioLocalAccounts aggregation) correctly
// surfaces them as separate line items with distinct labels, but the
// client rendered/selected them using performanceAccountId alone, which
// collided. Caused a React duplicate-key warning AND a silent-wrong-mapping
// bug: selecting the second owner's account in "Link to existing" resolved
// to the first owner's account instead, since both <option> values were
// identical strings.

function makePortfolio(
  overrides: Partial<NonNullable<PreviewData["portfolio"]>> = {},
): NonNullable<PreviewData["portfolio"]> {
  return {
    snapshotDate: "2026-06-01",
    homeValue: null,
    allAccounts: [],
    debtAccounts: [],
    localAccounts: [
      {
        label: "Traditional IRA — Alice",
        balance: 50000,
        performanceAccountId: 5,
        ownerPersonId: 1,
      },
      {
        label: "Traditional IRA — Bob",
        balance: 30000,
        performanceAccountId: 5,
        ownerPersonId: 2,
      },
    ],
    assetAccounts: [],
    mortgageAccounts: [],
    trackingAccounts: [
      {
        id: "remote-1",
        name: "Remote IRA",
        balance: 30000,
        type: "other",
      },
    ],
    existingMappings: [],
    ...overrides,
  };
}

describe("PortfolioSection — shared performanceAccountId across owners", () => {
  it("renders both owners' accounts without a duplicate-key collision", () => {
    const portfolio = makePortfolio();
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    render(<PortfolioSection service="ynab" portfolio={portfolio} />);
    // Each account appears once in the "Add mapping" optgroup and once in
    // the per-tracking-account "Link to existing" select — 2 occurrences
    // each, not collapsed/duplicated/omitted by a React key collision.
    expect(screen.getAllByText(/Traditional IRA — Alice/)).toHaveLength(2);
    expect(screen.getAllByText(/Traditional IRA — Bob/)).toHaveLength(2);
    const keyWarning = errorSpy.mock.calls.find((c) =>
      String(c[0]).includes("same key"),
    );
    expect(keyWarning).toBeUndefined();
    errorSpy.mockRestore();
  });

  it("selecting the second owner's option in 'Link to existing' maps to that owner, not the first match", () => {
    const portfolio = makePortfolio();
    render(<PortfolioSection service="ynab" portfolio={portfolio} />);

    const select = screen
      .getByText("Link to existing...")
      .closest("select") as HTMLSelectElement;
    const bobOption = Array.from(select.options).find((o) =>
      o.textContent?.includes("Bob"),
    )!;
    fireEvent.change(select, { target: { value: bobOption.value } });

    expect(mutationCalls("sync.updateAccountMappings")).toHaveLength(1);
    const call = mutationCalls("sync.updateAccountMappings")[0] as {
      mappings: { localName: string; ownerPersonId?: number }[];
    };
    const newMapping = call.mappings[call.mappings.length - 1]!;
    expect(newMapping.localName).toBe("Traditional IRA — Bob");
    expect(newMapping.ownerPersonId).toBe(2);
  });

  it("the home is offered once it is entered, and its link brings the balance in", () => {
    const { rerender } = render(
      <PortfolioSection service="actual" portfolio={makePortfolio()} />,
    );
    const homeOption = () =>
      Array.from(
        screen.getByLabelText<HTMLSelectElement>("Ledgr Account").options,
      ).find((o) => o.textContent?.startsWith("Home Value"));
    expect(homeOption()).toBeUndefined();
    rerender(
      <PortfolioSection
        service="actual"
        portfolio={makePortfolio({ homeValue: 400000 })}
      />,
    );
    fireEvent.change(screen.getByLabelText("Ledgr Account"), {
      target: { value: homeOption()!.value },
    });
    fireEvent.change(screen.getByLabelText("Tracking Account"), {
      target: { value: "remote-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add", hidden: true }));
    expect(mutationCalls("sync.updateAccountMappings")).toEqual([
      {
        service: "actual",
        mappings: [
          {
            localId: "home",
            localName: "Home Value",
            remoteAccountId: "remote-1",
            syncDirection: "pull",
          },
        ],
      },
    ]);
  });

  it("a part whose name the other part shares is added with its own owner, and the other stays on offer", () => {
    const part = { label: "Our IRA", performanceAccountId: 5 };
    const portfolio = makePortfolio({
      localAccounts: [
        { ...part, balance: 50000, ownerPersonId: 1 },
        { ...part, balance: 30000, ownerPersonId: 2 },
      ],
    });
    const { rerender } = render(
      <PortfolioSection service="actual" portfolio={portfolio} />,
    );
    const options = () =>
      Array.from(
        screen.getByLabelText<HTMLSelectElement>("Ledgr Account").options,
      ).filter((o) => o.textContent?.startsWith("Our IRA"));
    fireEvent.change(screen.getByLabelText("Ledgr Account"), {
      target: { value: options()[1]!.value },
    });
    fireEvent.change(screen.getByLabelText("Tracking Account"), {
      target: { value: "remote-1" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Add", hidden: true }));
    const saved = {
      localId: "performance:5",
      localName: "Our IRA",
      remoteAccountId: "remote-1",
      syncDirection: "push" as const,
      performanceAccountId: 5,
      ownerPersonId: 2,
    };
    expect(mutationCalls("sync.updateAccountMappings")).toEqual([
      { service: "actual", mappings: [saved] },
    ]);
    rerender(
      <PortfolioSection
        service="actual"
        portfolio={{ ...portfolio, existingMappings: [saved] }}
      />,
    );
    expect(options().map((o) => o.textContent)).toEqual([
      "Our IRA ($50,000.00)",
    ]);
  });
});

describe.each(["ynab", "actual"] as const)(
  "PortfolioSection — an account renamed after its mapping was saved (%s)",
  (service) => {
    const part = (
      performanceAccountId: number,
      label: string,
      balance: number,
      extra: { formerLabel?: string; ownerPersonId?: number } = {},
    ) => ({
      performanceAccountId,
      label,
      balance,
      ownerPersonId: null,
      ...extra,
    });
    const saved = (
      performanceAccountId: number,
      localName: string,
      remoteAccountId = "remote-1",
    ) => ({
      localId: `performance:${performanceAccountId}`,
      localName,
      remoteAccountId,
      syncDirection: "push" as const,
      performanceAccountId,
    });
    const remote = (id: string) => ({
      id,
      name: `Remote ${id}`,
      balance: 0,
      type: "other" as const,
    });
    const show = (overrides: Parameters<typeof makePortfolio>[0]) =>
      render(
        <PortfolioSection
          service={service}
          portfolio={makePortfolio({
            trackingAccounts: [remote("remote-1"), remote("remote-2")],
            ...overrides,
          })}
        />,
      );
    /** The Ledgr accounts both pickers offer (the fixed Cash rows left out). */
    const offered = () =>
      ["Ledgr Account", "Link to existing account"].map((name) =>
        screen
          .queryAllByRole<HTMLOptionElement>("option", { hidden: true })
          .filter(
            (o) => o.closest("select")?.getAttribute("aria-label") === name,
          )
          .filter((o) => /^(performance|asset|debt|mortgage):/.test(o.value))
          .map((o) => o.value.split("|")[1]),
      );
    const sentMappings = () =>
      (
        mutationCalls("sync.updateAccountMappings").at(-1) as {
          mappings: unknown[];
        }
      ).mappings;

    const renamed = part(1, "Joint Rollover IRA (Acme)", 40000, {
      formerLabel: "Joint IRA (Acme)",
    });
    const other = part(2, "Joint New IRA (Acme)", 5000);

    it.each([
      ["before the account had a label", "Joint IRA (Acme)"],
      ["under an earlier label", "Joint Old IRA (Acme)"],
    ])("isn't offered again when saved %s", (_when, localName) => {
      show({
        localAccounts: [renamed, other],
        existingMappings: [saved(1, localName)],
      });
      expect(offered()).toEqual([[other.label], [other.label]]);
      expect(screen.getByText(renamed.label)).toBeInTheDocument();
      expect(screen.queryByText(localName)).toBeNull();
    });

    it("isn't offered again on an install with no labels or institution", () => {
      show({
        localAccounts: [part(1, "Joint IRA ()", 40000)],
        existingMappings: [saved(1, "IRA")],
      });
      expect(offered()).toEqual([[], []]);
      expect(screen.getByText("Joint IRA ()")).toBeInTheDocument();
    });

    it("counts in the rollup, under its name now", () => {
      show({
        localAccounts: [renamed, other],
        existingMappings: [
          saved(1, "Joint Old IRA (Acme)"),
          saved(2, other.label),
        ],
      });
      expect(
        screen.getByText(/Joint Rollover IRA \(Acme\) \+ Joint New IRA/),
      ).toHaveTextContent("$45,000");
    });

    it("leaves an open debt on offer when a paid-off one of its name is mapped", () => {
      show({
        localAccounts: [],
        debtAccounts: [
          {
            id: 9,
            label: "Car loan",
            value: -8000,
            enteredBalance: 8000,
            apiBalance: undefined,
            apiBalanceDate: null,
          },
        ],
        existingMappings: [
          {
            localId: "debt:4",
            localName: "Car loan",
            remoteAccountId: "remote-1",
            syncDirection: "pull",
            debtId: 4,
          },
        ],
      });
      expect(offered()).toEqual([["Car loan"], ["Car loan"]]);
    });

    describe("shared by two owners", () => {
      const alex = part(1, "Alex Rollover IRA (Acme)", 30000, {
        formerLabel: "Alex IRA (Acme)",
        ownerPersonId: 1,
      });
      const sam = part(1, "Sam Rollover IRA (Acme)", 20000, {
        formerLabel: "Sam IRA (Acme)",
        ownerPersonId: 2,
      });

      it("offers only the other owner's part when the name before the label fits one", () => {
        show({
          localAccounts: [alex, sam],
          existingMappings: [saved(1, "Sam IRA (Acme)")],
        });
        expect(offered()).toEqual([[alex.label], [alex.label]]);
        expect(screen.getByText(sam.label)).toBeInTheDocument();
      });

      it("offers neither part when the saved name fits none", () => {
        show({
          localAccounts: [alex, sam],
          existingMappings: [saved(1, "Sam Old IRA (Acme)")],
        });
        expect(offered()).toEqual([[], []]);
        expect(screen.getByText("Sam Old IRA (Acme)")).toBeInTheDocument();
      });

      it("counts each part once in the rollup when two saved names fit none", () => {
        show({
          localAccounts: [alex, sam],
          existingMappings: [
            saved(1, "Alex Old IRA (Acme)"),
            saved(1, "Sam Old IRA (Acme)"),
          ],
        });
        expect(
          screen.getByText(/Alex Old IRA \(Acme\) \+ Sam Old IRA/),
        ).toHaveTextContent("$50,000");
      });
    });

    it("sends the other mappings back as stored on an add, a removal and a direction change", () => {
      const old = saved(1, "Joint Old IRA (Acme)");
      // A sync setting only a newer Ledgr knows.
      const unreadable = Object.assign(
        saved(2, "Joint IRA (Acme)", "remote-3"),
        { syncDirection: "mirror" },
      );
      const car = {
        localId: "asset:4",
        localName: "Car",
        remoteAccountId: "remote-4",
        syncDirection: "both" as const,
        assetId: 4,
      };
      const existingMappings = [old, unreadable, car];
      show({
        localAccounts: [
          renamed,
          part(2, "Joint New IRA (Acme)", 5000, {
            formerLabel: "Joint IRA (Acme)",
          }),
          part(3, "Sam 401k (Acme)", 7000),
        ],
        assetAccounts: [{ id: 4, label: "Car", balance: 9000 }],
        existingMappings,
      });

      fireEvent.change(screen.getByLabelText("Link to existing account"), {
        target: { value: "performance:3|Sam 401k (Acme)" },
      });
      expect(sentMappings()).toEqual([
        ...existingMappings,
        { ...saved(3, "Sam 401k (Acme)", "remote-2"), ownerPersonId: null },
      ]);

      fireEvent.click(screen.getAllByText("×")[2]!);
      expect(sentMappings()).toEqual([old, unreadable]);

      fireEvent.click(screen.getByTitle(/click to change/));
      expect(sentMappings()).toEqual([
        old,
        unreadable,
        { ...car, syncDirection: "pull" },
      ]);
    });
  },
);

describe.each(["ynab", "actual"] as const)(
  "PortfolioSection — which way a link goes (%s)",
  (service) => {
    const car = { id: 4, label: "Car", balance: 9000 };
    const carLink = (syncDirection: "pull" | "push" | "both") => ({
      localId: "asset:4",
      localName: "Car",
      remoteAccountId: "remote-1",
      syncDirection,
      assetId: 4,
    });
    const iraLink = (ownerPersonId: number) => ({
      localId: "performance:5",
      localName: "Traditional IRA",
      remoteAccountId: "remote-1",
      syncDirection: "push" as const,
      performanceAccountId: 5,
      ownerPersonId,
    });
    const show = (overrides: Parameters<typeof makePortfolio>[0]) =>
      render(
        <PortfolioSection
          service={service}
          portfolio={makePortfolio(overrides)}
        />,
      );

    it.each([
      ["asset:4|Car", "Pull", "pull"],
      ["performance:5|Traditional IRA — Alice|1", "Push", "push"],
    ])("a new link to %s goes %s, with no choice", (value, shown, saved) => {
      show({ assetAccounts: [car] });
      fireEvent.change(screen.getByLabelText("Ledgr Account"), {
        target: { value },
      });
      fireEvent.change(screen.getByLabelText("Tracking Account"), {
        target: { value: "remote-1" },
      });
      expect(screen.queryByLabelText("Dir")).toBeNull();
      expect(screen.getByText(shown)).toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: "Add", hidden: true }),
      );
      expect(mutationCalls("sync.updateAccountMappings")).toMatchObject([
        { service, mappings: [{ syncDirection: saved }] },
      ]);
    });

    it("a link saved with its own direction has nothing to click", () => {
      show({ assetAccounts: [car], existingMappings: [carLink("pull")] });
      expect(screen.getByText("→ pull")).toBeInTheDocument();
      expect(screen.queryByTitle(/click to change/)).toBeNull();
    });

    it("an asset an older version saved as push shows it, and a click sets pull", () => {
      show({ assetAccounts: [car], existingMappings: [carLink("push")] });
      fireEvent.click(screen.getByText("← push"));
      expect(mutationCalls("sync.updateAccountMappings")).toEqual([
        { service, mappings: [carLink("pull")] },
      ]);
    });

    it("the total counts what is sent, never an asset", () => {
      show({
        assetAccounts: [car],
        existingMappings: [iraLink(1), iraLink(2), carLink("push")],
      });
      expect(
        screen.getByText(/Alice \+ Traditional IRA — Bob =/),
      ).toHaveTextContent(
        "Traditional IRA — Alice + Traditional IRA — Bob = $80,000.00 → Remote IRA",
      );
    });
  },
);
