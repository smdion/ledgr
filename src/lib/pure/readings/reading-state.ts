/**
 * The states every reading shares, so pages, the report and the chat name them one way: a
 * Simulation run's state, why a figure is missing, and what dollars a money figure is in.
 */
import type { SimulationPresetKey } from "@/lib/constants";

/** A reading's Simulation run: a cached run with its own time (ISO) and preset, or why none is
 *  read. */
export type RunState =
  | { status: "ran"; ranAt: string; preset: SimulationPresetKey }
  | { status: "notRun" | "notSetUp" };

/** Why a figure isn't there. Missing is never zero. */
export type MissingStatus =
  | "notEntered"
  | "notRun"
  | "notSetUp"
  | "retired"
  | "notConnected"
  | "unavailable"
  | "noActiveJob"
  | "notEnoughKnown";

/** A figure a reading can't give, in the page's own words, and where it's entered or run. */
export type Missing<Text extends string = string> = {
  key: string;
  label: Text;
  status: MissingStatus;
  says: Text;
  enterOn: { page: Text; card: Text; field?: Text };
};

/** A money figure's dollars: today's, a given year's, or as recorded on the household's day
 *  (YYYY-MM-DD) of a snapshot. Null: not money. */
export type Dollars =
  { today: true } | { yearOf: number } | { recordedOn: string } | null;
