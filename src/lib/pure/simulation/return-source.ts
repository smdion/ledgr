/** A profile's return source applied to the stored asset classes: market history as stored, or
 *  Vanguard's forecast restated above the inflation it includes. */
import {
  CLASS_FORECASTS,
  FORECAST_INFLATION,
} from "@/lib/config/class-forecasts";
import type { ReturnFigureKind } from "@/lib/config/enum-values";
import type { ReturnSource } from "@/lib/constants/return-source";

type SourcedClass = {
  name: string;
  storedReturn: number;
  stdDev: number;
  kind: ReturnFigureKind;
  ownFigures: boolean;
};

const isForecastClass = (name: string): name is keyof typeof CLASS_FORECASTS =>
  Object.hasOwn(CLASS_FORECASTS, name);

/** With `forecast`, each shipped class Vanguard covers takes its forecast, divided by
 *  (1 + FORECAST_INFLATION) as the return and swing above inflation. Own classes stay as stored. */
export function classesAtReturnSource<T extends SourcedClass>(
  classes: readonly T[],
  source: ReturnSource,
): T[] {
  if (source === "history") return [...classes];
  return classes.map((c) => {
    if (c.ownFigures || !isForecastClass(c.name)) return c;
    const forecast = CLASS_FORECASTS[c.name];
    return {
      ...c,
      storedReturn: (1 + forecast.compounded) / (1 + FORECAST_INFLATION) - 1,
      stdDev: forecast.volatility / (1 + FORECAST_INFLATION),
      kind: "compounded",
    };
  });
}
