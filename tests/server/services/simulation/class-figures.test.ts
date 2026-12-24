/**
 * What the Simulation says about its asset class figures (classFigures): market history while any
 * class still holds it, and the classes with the household's own numbers, stored, saved
 * or sent with one run.
 */
import { describe, expect, it } from "vitest";
import { CLASS_FORECAST_SOURCE } from "@/lib/config/class-forecasts";
import { CLASS_HISTORY_MIX_SOURCE } from "@/lib/config/class-history";
import type { ReturnSource } from "@/lib/constants/return-source";
import {
  CORRELATION_ESTIMATE_SOURCE,
  CORRELATION_HISTORY_SOURCE,
} from "@/lib/config/class-correlations";
import {
  classFigures,
  correlationSources,
} from "@/server/services/simulation/class-figures";

describe("where the correlations come from", () => {
  const classes = [
    { id: 1, name: "US Equities" },
    { id: 2, name: "US Bonds" },
    { id: 3, name: "Cash" },
  ];
  const pair = (
    a: number,
    b: number,
    value: number,
    source: string | null,
  ) => ({
    classAId: a,
    classBId: b,
    correlation: value,
    source,
  });
  const read = (...pairs: ReturnType<typeof pair>[]) =>
    correlationSources(pairs, classes);

  it("the shipped values, in either order, are the published history's", () => {
    expect(
      read(
        pair(1, 2, 0.14, CORRELATION_HISTORY_SOURCE),
        pair(3, 1, 0.02, CORRELATION_HISTORY_SOURCE),
      ),
    ).toEqual({ history: "1961 to 2026", estimate: false, own: [] });
  });

  it("a value changed in the database, or with no known source, is the household's own", () => {
    expect(
      read(
        pair(1, 2, 0.3, CORRELATION_HISTORY_SOURCE),
        pair(1, 3, 0.02, null),
        pair(2, 3, 0.26, CORRELATION_HISTORY_SOURCE),
      ),
    ).toEqual({
      history: "1961 to 2026",
      estimate: false,
      own: [
        ["US Equities", "US Bonds"],
        ["US Equities", "Cash"],
      ],
    });
  });

  it("names Ledgr's older estimate, and leaves out a class that is turned off", () => {
    expect(
      read(
        pair(1, 2, -0.1, CORRELATION_ESTIMATE_SOURCE),
        pair(1, 9, 0.5, "Set on this install"),
      ),
    ).toEqual({ history: null, estimate: true, own: [] });
  });
});

const cls = (id: number, name: string, ownFigures = false) => ({
  id,
  name,
  storedReturn: 0.05,
  stdDev: 0.1,
  kind: "compounded" as const,
  ownFigures,
});
const model = (
  dbAssetClasses: ReturnType<typeof cls>[],
  savedAssetOverrides: { id: number; stdDev: number }[] = [],
  classesFrom: ReturnSource = "history",
) => ({ classesFrom, dbAssetClasses, savedAssetOverrides });

describe("where the asset class figures come from", () => {
  it("names market history when every class holds it", () => {
    expect(classFigures(model([cls(1, "Stocks"), cls(2, "Cash")]))).toEqual({
      hasAssetClassOverrides: false,
      classFigures: { published: CLASS_HISTORY_MIX_SOURCE, own: [] },
    });
  });

  it("names Vanguard's forecast when the profile's classes come from it", () => {
    expect(
      classFigures(model([cls(1, "Stocks")], [], "forecast")).classFigures,
    ).toEqual({ published: CLASS_FORECAST_SOURCE, own: [] });
  });

  it("names a class whose row has no source, and one a saved or a run's change touches", () => {
    const classes = [cls(1, "Stocks"), cls(2, "Cash", true), cls(3, "TIPS")];
    expect(classFigures(model(classes))).toMatchObject({
      hasAssetClassOverrides: false,
      classFigures: { own: ["Cash"] },
    });
    expect(
      classFigures(model(classes, [{ id: 1, stdDev: 0.2 }])),
    ).toMatchObject({
      hasAssetClassOverrides: true,
      classFigures: {
        published: CLASS_HISTORY_MIX_SOURCE,
        own: ["Stocks", "Cash"],
      },
    });
    expect(
      classFigures(model(classes), [{ id: 3, compoundedReturn: 0.04 }]),
    ).toMatchObject({
      hasAssetClassOverrides: true,
      classFigures: { own: ["Cash", "TIPS"] },
    });
  });

  it("claims no published source when every class is the household's own", () => {
    expect(classFigures(model([cls(1, "Stocks", true)])).classFigures).toEqual({
      published: null,
      own: ["Stocks"],
    });
  });
});
