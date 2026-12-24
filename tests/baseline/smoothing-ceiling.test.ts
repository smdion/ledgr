/**
 * RMD smoothing with no ceiling of its own saved follows the Bracket Ceiling, from the stored
 * setting through the server to the projection's conversions.
 */
// First: the SQLite harness's mocks, then the baseline's.
import "../routers/setup-mocks";
import "./mocks";
import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { createTestCaller } from "../routers/setup-app";
import { HOUSEHOLDS } from "./households";
import { conversionVariant } from "./households-converting";
import { seedHousehold } from "./seed";
import { BASELINE_NOW } from "./router-suite";

beforeAll(() => {
  vi.useFakeTimers({ toFake: ["Date"], now: BASELINE_NOW });
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new Error("network disabled in baseline"))),
  );
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

/** Each year's conversion, with Roth Conversions off, so smoothing alone converts. */
async function conversions(ceiling: string | null) {
  const household = conversionVariant(
    HOUSEHOLDS.find((h) => h.key === "e2e-d")!,
  );
  const { caller, cleanup } = await createTestCaller();
  try {
    await seedHousehold(caller, {
      ...household,
      settings: {
        ...household.settings,
        // A need far under the RMDs, so smoothing reaches past the 12% bracket.
        withdrawalStrategy: "fixed",
        enableRothConversions: false,
        rothBracketTarget: "0.12",
        rmdSmoothingMaxBracketTarget: ceiling,
      },
    });
    const { result } = await caller.projection.computeProjection({});
    return result!.projectionByYear.map((y) =>
      "rothConversionAmount" in y ? (y.rothConversionAmount ?? 0) : 0,
    );
  } finally {
    await cleanup();
  }
}

describe("RMD smoothing with no saved ceiling", () => {
  it("converts as with the Bracket Ceiling's own rate saved, not as with 24%", async () => {
    const unset = await conversions(null);
    expect(unset.some((c) => c > 0)).toBe(true);
    expect(unset).toEqual(await conversions("0.12"));
    expect(unset).not.toEqual(await conversions("0.24"));
  }, 120_000);
});
