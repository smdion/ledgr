/**
 * A lump sum the forms save names its account by id, from Changes by year and
 * from the Brokerage page. A name that picks more than one part, or money
 * linked to no account, saves a null id.
 */
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { LumpSumFields } from "@/components/retirement-projection/overrides/override-field-parts";
import { LumpSumForm } from "@/components/retirement-projection/lump-sum-form";
import { accountOption } from "@/components/retirement-projection/lump-sum-target";
import type { LumpSumEvent } from "@/components/retirement-projection/types";
import type { IndividualAccountYearBalance } from "@/lib/pure/accounts/account-balances.types";

/** The projection's rows: one owner's 401k, an IRA held in two owners' parts
 *  (one row per part, each with the account's id), and money linked to no
 *  account (no id). */
const part = (
  name: string,
  ownerName: string,
  ownerPersonId: number,
  id?: number,
) => ({
  name,
  category: "401k",
  taxType: "preTax",
  ownerName,
  ownerPersonId,
  ...(id !== undefined ? { performanceAccountId: id } : {}),
});
const rows = [
  part("Invented 401k", "Invented Earner", 61, 81),
  part("Invented Joint IRA", "Invented Earner", 61, 82),
  part("Invented Joint IRA", "Invented Spouse", 62, 82),
  part("Invented Loose", "Invented Earner", 61),
] as IndividualAccountYearBalance[];

function addLumpSum(amount: string, option?: string) {
  if (option)
    fireEvent.change(screen.getByLabelText("Account"), {
      target: { value: option },
    });
  fireEvent.change(screen.getByPlaceholderText("$50,000"), {
    target: { value: amount },
  });
  fireEvent.click(screen.getByText("Add"));
}

describe("a saved lump sum's account", () => {
  it("Changes by year: the account's and the owner's ids", () => {
    const setAccumOverrides = vi.fn();
    const state = {
      individualAccountNames: rows.map((r) => accountOption(r)),
      setAccumOverrides,
      setDecumOverrides: vi.fn(),
      result: { projectionByYear: [] },
    };
    render(
      <LumpSumFields
        isPostRetirement={false}
        resetWizard={vi.fn()}
        state={state as never}
        year={2040}
      />,
    );
    addLumpSum("1000");
    addLumpSum("2000", "Invented Joint IRA::Invented Spouse");
    addLumpSum("3000", "Invented Loose::Invented Earner");
    let saved: { lumpSums: object[] }[] = [];
    for (const [update] of setAccumOverrides.mock.calls) saved = update(saved);

    const added = saved.flatMap((o) => o.lumpSums);
    expect(added).toEqual([
      expect.objectContaining({
        targetAccountName: "Invented 401k",
        targetOwnerName: "Invented Earner",
        targetPerformanceAccountId: 81,
        targetOwnerPersonId: 61,
      }),
      expect.objectContaining({
        targetAccountName: "Invented Joint IRA",
        targetOwnerName: "Invented Spouse",
        targetPerformanceAccountId: 82,
        targetOwnerPersonId: 62,
      }),
      expect.objectContaining({
        targetAccountName: "Invented Loose",
        targetPerformanceAccountId: null,
      }),
    ]);
    expect(added[2]).not.toHaveProperty("targetOwnerPersonId");
  });

  it("the Brokerage page: a name two parts share saves a null id", () => {
    const onAdd = vi.fn<(ls: LumpSumEvent) => void>();
    render(
      <LumpSumForm
        accounts={rows.map((r) => accountOption(r, false))}
        onAdd={onAdd}
        allowWithdrawals
      />,
    );
    addLumpSum("750");
    addLumpSum("250", "Invented Joint IRA::");
    const events = onAdd.mock.calls.map(([e]) => e);
    expect(events[0]).toMatchObject({
      targetAccountName: "Invented 401k",
      targetOwnerName: "",
      targetPerformanceAccountId: 81,
      targetOwnerPersonId: 61,
    });
    expect(events[1]).toMatchObject({
      targetAccountName: "Invented Joint IRA",
      targetPerformanceAccountId: null,
    });
    expect(events[1]).not.toHaveProperty("targetOwnerPersonId");
  });
});
