/**
 * "→ Fund" says what goes in every Budget Profile before anything is removed: the
 * question comes first, and a "no" or a failed read converts nothing.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";

const { ask, toastError, fetchParts, utils } = vi.hoisted(() => {
  const fetchParts = vi.fn();
  return {
    ask: vi.fn(),
    toastError: vi.fn(),
    fetchParts,
    utils: { savings: { computeItemToFund: { fetch: fetchParts } } },
  };
});

vi.mock("@/lib/trpc", () => ({ trpc: { useUtils: () => utils } }));
vi.mock("@/components/ui/confirm-dialog", () => ({ confirm: ask }));
vi.mock("@/lib/hooks/use-toast", () => ({ toast: { error: toastError } }));

import { useConvertToFund } from "@/components/budget/use-convert-to-fund";

const OWN =
  'Convert "Car repairs" to a sinking fund? The budget item is removed, and the fund gets its monthly amount.';

async function click() {
  const mutate = vi.fn();
  const { result } = renderHook(() => useConvertToFund({ mutate }));
  await act(() => result.current(7, "Car repairs"));
  return mutate;
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("useConvertToFund", () => {
  it("names each other profile whose line goes, its amount, and each that keeps it", async () => {
    fetchParts.mockResolvedValue({
      others: [
        { profileName: "Lean Year", monthly: 150, removed: true },
        { profileName: "Relocated", monthly: 80, removed: true },
        { profileName: "Old plan", monthly: 0, removed: false },
      ],
      retirementLoss: 1800,
    });
    ask.mockResolvedValue(true);
    const mutate = await click();
    expect(ask.mock.calls[0]![0]).toBe(
      `${OWN} The same item is also removed from these Budget profiles, and the fund gets each one's own amount there: Lean Year ($150.00 a month), Relocated ($80.00 a month). It stays in these Budget profiles, where it is linked to a contribution, a loan or another budget category, and the fund gets $0 there: Old plan. This lowers your Retirement budget by $1,800.00 a year, because a fund isn't counted as retirement spending.`,
    );
    expect(mutate.mock.calls).toEqual([
      [{ budgetItemId: 7, goalName: "Car repairs", targetMode: "ongoing" }],
    ]);
  });

  it("asks about this budget alone when nothing else moves, and a no converts nothing", async () => {
    fetchParts.mockResolvedValue({ others: [], retirementLoss: 0 });
    ask.mockResolvedValue(false);
    const mutate = await click();
    expect(ask.mock.calls[0]![0]).toBe(OWN);
    expect(mutate).not.toHaveBeenCalled();
  });

  it("a failed read says so, and neither asks nor converts", async () => {
    fetchParts.mockRejectedValue(new Error("Budget item not found"));
    const mutate = await click();
    expect(toastError).toHaveBeenCalledTimes(1);
    expect(ask).not.toHaveBeenCalled();
    expect(mutate).not.toHaveBeenCalled();
  });
});
