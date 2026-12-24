/** A profile's return source applied to the stored asset classes: market history as stored, or
 *  Vanguard's forecast restated above the inflation it includes. */
import {
  CLASS_FORECASTS,
  FORECAST_INFLATION,
} from "@/lib/config/class-forecasts";
import { CLASS_HISTORY } from "@/lib/config/class-history";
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

/** A forecast restated above the inflation Vanguard's figures include. */
const aboveForecastInflation = (rate: number) =>
  (1 + rate) / (1 + FORECAST_INFLATION) - 1;

/** Each class Vanguard covers, with its market history and Vanguard's figure above inflation and
 *  as published, for the Methodology table. */
export const returnSourceRows = () =>
  // The guard drops nothing: it narrows Object.entries' string keys to the forecast's classes.
  Object.entries(CLASS_FORECASTS).flatMap(([name, forecast]) =>
    isForecastClass(name)
      ? [
          {
            name,
            history: CLASS_HISTORY[name],
            forecastAbove: aboveForecastInflation(forecast.compounded),
            forecast,
          },
        ]
      : [],
  );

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
      storedReturn: aboveForecastInflation(forecast.compounded),
      stdDev: forecast.volatility / (1 + FORECAST_INFLATION),
      kind: "compounded",
    };
  });
}
