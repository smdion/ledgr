/**
 * The savings rate switches sit on the browser choice store, under their own
 * browser key: a viewer's stay in their browser, an admin's are saved, and
 * every hook on the switches shows a change at once.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  useSavingsRateChoices,
  useSavingsRateOptions,
} from "@/lib/hooks/use-savings-rate-options";
import {
  SK_SAVINGS_RATE_INCLUDE_PORTFOLIO,
  SK_SAVINGS_RATE_MATCH,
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

const user = vi.hoisted(() => ({
  current: {
    name: "Sam",
    role: "viewer" as "admin" | "viewer",
    permissions: [] as string[],
  },
}));
vi.mock("@/lib/context/user-context", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/context/user-context")>()),
  useUser: () => user.current,
}));

const UPSERT = "settings.appSettings.upsert";
const BROWSER_KEY = "ledgr-savings-rate-options";

beforeEach(() => {
  localStorage.clear();
  resetTrpcMock();
  holdMutation(UPSERT);
  setQuery("settings.appSettings.list", [
    { key: SK_SAVINGS_RATE_MATCH, value: "auto" },
  ]);
});

// The store lives as long as the module, so the read case runs first.
describe("the savings rate switches", () => {
  it("read a viewer's switches from the browser key they were saved under", () => {
    user.current = { name: "Sam", role: "viewer", permissions: [] };
    localStorage.setItem(
      BROWSER_KEY,
      JSON.stringify({ match: "include", portfolio: false }),
    );
    const { result } = renderHook(() => useSavingsRateChoices());

    expect(result.current.match).toBe("include");
    expect(result.current.includePortfolio).toBe(false);
  });

  it("keep a viewer's toggle in their browser and show it in every hook", () => {
    user.current = { name: "Sam", role: "viewer", permissions: [] };
    const choices = renderHook(() => useSavingsRateChoices());
    const options = renderHook(() => useSavingsRateOptions(false));

    act(() => {
      choices.result.current.toggleMatch(false);
    });

    expect(choices.result.current.match).toBe("exclude");
    expect(options.result.current.excludeMatch).toBe(true);
    expect(JSON.parse(localStorage.getItem(BROWSER_KEY) ?? "null")).toEqual({
      match: "exclude",
    });
    expect(mutationCalls(UPSERT)).toHaveLength(0);
  });

  it("keep both of two toggles made before a re-render", () => {
    user.current = { name: "Sam", role: "viewer", permissions: [] };
    const { result } = renderHook(() => useSavingsRateChoices());
    const { toggleMatch, togglePortfolio } = result.current;

    act(() => {
      toggleMatch(true);
      togglePortfolio(true);
    });

    expect(result.current.match).toBe("include");
    expect(result.current.includePortfolio).toBe(false);
  });

  it("save an admin's toggle for the household, not in the browser", () => {
    user.current = { name: "Sam", role: "admin", permissions: [] };
    const { result } = renderHook(() => useSavingsRateChoices());

    act(() => {
      result.current.togglePortfolio(false);
    });

    expect(result.current.includePortfolio).toBe(true);
    expect(localStorage.getItem(BROWSER_KEY)).toBeNull();
    expect(mutationCalls(UPSERT)).toEqual([
      { key: SK_SAVINGS_RATE_INCLUDE_PORTFOLIO, value: true },
    ]);
  });
});
