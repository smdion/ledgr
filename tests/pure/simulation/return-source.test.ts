/**
 * A profile's return source applied to its asset classes (classesAtReturnSource): market history
 * as stored, or Vanguard's forecast with its 2.0% inflation taken out, so the plan's own inflation
 * is the only inflation a run counts.
 */
import { describe, expect, it } from "vitest";
import {
  CLASS_FORECASTS,
  FORECAST_INFLATION,
} from "@/lib/config/class-forecasts";
import { CLASS_HISTORY } from "@/lib/config/class-history";
import {
  classesAtReturnSource,
  returnSourceRows,
} from "@/lib/pure/simulation/return-source";

const shipped = (name: string, ownFigures = false) => ({
  id: 1,
  name,
  storedReturn: 0.066,
  stdDev: 0.167,
  kind: "compounded" as const,
  ownFigures,
});

describe("classesAtReturnSource", () => {
  it("keeps the stored classes with market history", () => {
    const classes = [shipped("US Equities")];
    expect(classesAtReturnSource(classes, "history")).toEqual(classes);
  });

  it("restates Vanguard's figures above its 2.0% inflation", () => {
    expect(FORECAST_INFLATION).toBe(0.02);
    const [us] = classesAtReturnSource([shipped("US Equities")], "forecast");
    // US equities: 6.0% including 2.0% inflation is 1.06 / 1.02 - 1 = 3.92% above it.
    expect(us?.storedReturn).toBeCloseTo(0.039216, 6);
    expect(us?.stdDev).toBeCloseTo(0.168 / 1.02, 9);
    expect(us?.kind).toBe("compounded");
    // At a plan's 2.0% inflation the run grows at Vanguard's own figure again.
    expect(((1 + (us?.storedReturn ?? 0)) * 1.02 - 1).toFixed(6)).toBe(
      CLASS_FORECASTS["US Equities"].compounded.toFixed(6),
    );
  });

  it("Methodology's rows: every class Vanguard covers, its market history, and Vanguard above inflation", () => {
    const rows = returnSourceRows();
    expect(rows.map((r) => r.name)).toEqual(Object.keys(CLASS_FORECASTS));
    const us = rows.find((r) => r.name === "US Equities");
    expect(us?.history).toEqual(CLASS_HISTORY["US Equities"]);
    // 6.0% as published, including 2.0% inflation: 1.06 / 1.02 - 1 = 3.92% above it.
    expect(us?.forecastAbove).toBeCloseTo(0.039216, 6);
    expect(us?.forecast.compounded).toBe(0.06);
  });

  it("keeps a class with the household's own figures, and one Vanguard doesn't cover", () => {
    const own = shipped("US Equities", true);
    const other = shipped("Gold");
    expect(classesAtReturnSource([own, other], "forecast")).toEqual([
      own,
      other,
    ]);
  });
});
