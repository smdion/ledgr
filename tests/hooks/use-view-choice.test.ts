/**
 * A view choice: an admin's is saved for the household through the setting
 * save; anyone else's stays in their own browser, with no save to refuse.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  useIntegerViewChoice,
  useViewChoice,
} from "@/lib/hooks/use-view-choice";
import { toast } from "@/lib/hooks/use-toast";
import { useSavingsProjectionYears } from "@/lib/hooks/use-savings-projection-years";
import { usePaycheckTaxYear } from "@/lib/hooks/use-household-income-summary";
import {
  SK_PAYCHECK_TAX_YEAR,
  SK_SAVINGS_PROJECTION_YEARS,
} from "@/lib/constants/settings-keys";
import {
  holdMutation,
  mutationCalls,
  resetTrpcMock,
  setQuery,
} from "../components/trpc-mock";

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../components/trpc-mock")).trpc,
}));
vi.mock("@/lib/hooks/use-toast", () => ({
  toast: { error: vi.fn() },
}));

const user = vi.hoisted(() => ({
  current: {
    name: "Sam",
    role: "admin" as "admin" | "viewer",
    permissions: [] as string[],
  },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));

const UPSERT = "settings.appSettings.upsert";

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  resetTrpcMock();
  holdMutation(UPSERT);
  setQuery("settings.appSettings.list", [{ key: "view_key", value: "a" }]);
});

describe("useViewChoice", () => {
  it("saves an admin's choice for the household", () => {
    user.current = { name: "Sam", role: "admin", permissions: [] };
    const { result } = renderHook(() => useViewChoice<string>("view_key", ""));

    act(() => {
      result.current[1]("b");
    });

    expect(result.current[0]).toBe("b");
    expect(mutationCalls(UPSERT)).toEqual([{ key: "view_key", value: "b" }]);
    expect(localStorage.getItem("view:view_key")).toBeNull();
  });

  it("keeps a viewer's choice in their browser, with no save and no toast", () => {
    user.current = { name: "Sam", role: "viewer", permissions: ["budget"] };
    const { result } = renderHook(() => useViewChoice<string>("view_key", ""));
    expect(result.current[0]).toBe("a");

    act(() => {
      result.current[1]("b");
    });

    expect(result.current[0]).toBe("b");
    expect(mutationCalls(UPSERT)).toHaveLength(0);
    expect(toast.error).not.toHaveBeenCalled();
    const reloaded = renderHook(() => useViewChoice<string>("view_key", ""));
    expect(reloaded.result.current[0]).toBe("b");
  });

  it("keeps a viewer's integer choice in their browser, read as an integer", () => {
    user.current = { name: "Sam", role: "viewer", permissions: [] };
    localStorage.setItem("view:width_key", JSON.stringify("240"));
    const { result } = renderHook(() => useIntegerViewChoice("width_key", 192));
    expect(result.current[0]).toBe(240);

    act(() => {
      result.current[1](300);
    });

    expect(result.current[0]).toBe(300);
    expect(mutationCalls(UPSERT)).toHaveLength(0);
  });

  it("keeps a viewer's projection years and tax year in their browser", () => {
    user.current = { name: "Sam", role: "viewer", permissions: [] };
    const years = renderHook(() => useSavingsProjectionYears());
    const taxYear = renderHook(() => usePaycheckTaxYear());

    act(() => {
      years.result.current[1](5);
      taxYear.result.current[1](2027);
    });

    expect(years.result.current[0]).toBe(5);
    expect(taxYear.result.current[0]).toBe(2027);
    expect(localStorage.getItem(`view:${SK_SAVINGS_PROJECTION_YEARS}`)).toBe(
      "5",
    );
    expect(localStorage.getItem(`view:${SK_PAYCHECK_TAX_YEAR}`)).toBe("2027");
    expect(mutationCalls(UPSERT)).toHaveLength(0);
    expect(toast.error).not.toHaveBeenCalled();
  });

  it("saves an admin's projection years for the household", () => {
    user.current = { name: "Sam", role: "admin", permissions: [] };
    const { result } = renderHook(() => useSavingsProjectionYears());

    act(() => {
      result.current[1](10);
    });

    expect(mutationCalls(UPSERT)).toEqual([
      { key: SK_SAVINGS_PROJECTION_YEARS, value: 10 },
    ]);
  });
});
