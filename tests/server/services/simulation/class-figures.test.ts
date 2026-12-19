/**
 * What the Simulation says about its asset class figures (classFigures): the published forecast
 * while any class still holds it, and the classes with the household's own numbers, stored, saved
 * or sent with one run.
 */
import { describe, expect, it } from "vitest";
import { CLASS_FORECAST_SOURCE } from "@/lib/config/class-forecasts";
import { classFigures } from "@/server/services/simulation/class-figures";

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
) => ({ dbAssetClasses, savedAssetOverrides });

describe("where the asset class figures come from", () => {
  it("names the published forecast when every class holds it", () => {
    expect(classFigures(model([cls(1, "Stocks"), cls(2, "Cash")]))).toEqual({
      hasAssetClassOverrides: false,
      classFigures: { published: CLASS_FORECAST_SOURCE, own: [] },
    });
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
        published: CLASS_FORECAST_SOURCE,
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
