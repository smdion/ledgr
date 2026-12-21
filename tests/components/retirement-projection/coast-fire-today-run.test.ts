/**
 * The Stop saving choices start only the Simulation they show: "Today" asks for one run at
 * today's age, and only "As early as possible" starts Coast FIRE's age search (one run per age).
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import {
  queryCalls,
  queryOptions,
  resetTrpcMock,
  setQuery,
  setQueryState,
  type MockOutput,
} from "../trpc-mock";

/** Every "Run automatically" switch on, the Coast FIRE Simulation's included, when set. */
const autoload = vi.hoisted(() => ({ allOn: false }));

vi.mock("@/lib/trpc", async () => ({
  trpc: (await import("../trpc-mock")).trpc,
}));
vi.mock("@/lib/hooks/use-persisted-setting", () => ({
  usePersistedToggle: (_key: string, defaultValue = false) => [
    autoload.allOn || defaultValue,
    vi.fn(),
  ],
}));

/** A fictional plan whose first projected year is at age 41. */
const TODAY_AGE = 41;

beforeEach(() => {
  autoload.allOn = false;
  resetTrpcMock();
  const projection: MockOutput<"projection.computeProjection"> = {
    result: { projectionByYear: [{ year: 2026, age: TODAY_AGE }] },
  };
  setQuery("projection.computeProjection", projection);
});

async function renderPage() {
  const { useProjectionFormState } =
    await import("@/components/retirement-projection/use-projection-form-state");
  const { useProjectionQueries } =
    await import("@/components/retirement-projection/use-projection-queries");
  return renderHook(() => {
    const form = useProjectionFormState();
    useProjectionQueries(form, { dollarMode: "real" });
    return form;
  });
}

/** The `enabled` of the last render's call of `path`. */
function lastEnabled(
  path:
    | "projection.computeCoastFireSimulation"
    | "projection.computeCoastFireProbe",
) {
  const options = queryOptions(path).at(-1) as { enabled?: boolean };
  return options.enabled;
}

describe("the Stop saving choices' Simulation runs", () => {
  it("Today runs one Simulation at today's age, not Coast FIRE's age search", async () => {
    const { result } = await renderPage();
    act(() => result.current.setProjectionView("coastFireToday"));
    expect(lastEnabled("projection.computeCoastFireSimulation")).toBe(false);
    expect(lastEnabled("projection.computeCoastFireProbe")).toBe(true);
    expect(queryCalls("projection.computeCoastFireProbe").at(-1)).toMatchObject(
      {
        probeAge: TODAY_AGE,
      },
    );
  });

  it("As early as possible starts the age search, and no run at today's age", async () => {
    const { result } = await renderPage();
    act(() => result.current.setProjectionView("coastFire"));
    expect(lastEnabled("projection.computeCoastFireSimulation")).toBe(true);
    expect(lastEnabled("projection.computeCoastFireProbe")).toBe(false);
  });

  it("with the search running on its own, Today waits for it, then reads its run", async () => {
    autoload.allOn = true;
    setQueryState("projection.computeCoastFireSimulation", {
      isFetching: true,
    });
    const { result, rerender } = await renderPage();
    act(() => result.current.setProjectionView("coastFireToday"));
    expect(lastEnabled("projection.computeCoastFireProbe")).toBe(false);
    setQuery("projection.computeCoastFireSimulation", { result: null });
    setQueryState("projection.computeCoastFireSimulation", {});
    rerender();
    expect(lastEnabled("projection.computeCoastFireProbe")).toBe(true);
  });
});
