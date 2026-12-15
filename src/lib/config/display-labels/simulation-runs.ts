// Words about the Simulation's runs that pages outside the Simulation panel read. No imports,
// so a page that shows one of them doesn't bundle the panel's labels.

/** The runs a strategy's deepest spending cut is read over: the Recommendations item and the
 *  chat both read it. */
export const WORST_RUNS = "the worst tenth of Simulation runs";

/** When the Simulation last ran, or that it hasn't: the Dashboard row, the Coast FIRE card,
 *  the Simulation tiles (`short`, under the time) and the chat's Simulation readings read it. */
export const SIMULATION_RUN_LABELS = {
  lastRun: "Simulated, last run",
  short: "last run",
  notRun: "Simulated: not run yet",
} as const;

/** The Simulation range tooltip's percentile rows: the table cell writes them, and the chat's
 *  answer check reads them as names, not figures. */
export const PERCENTILE_ROW_NAMES = {
  p95: "95th",
  p75: "75th",
  p25: "25th",
  p5: "5th",
} as const;

/** The Simulation's bands by their percentiles, each named by the middle share of runs it
 *  holds. Every surface names a band here. */
export const SIMULATION_BAND_NAMES = {
  "p25-p75": "Middle half of runs",
  "p10-p90": "Middle four-fifths of runs",
  "p5-p95": "Middle nine-tenths of runs",
} as const;

/** Each band with its name, `share` on the toggle, `tail` the runs each edge leaves out, and
 *  `view` the toggle tip's note. */
export const SIMULATION_BANDS = {
  "p25-p75": {
    name: SIMULATION_BAND_NAMES["p25-p75"],
    share: "Half",
    tail: "a quarter",
    view: "Tightest view, shows the most likely range.",
  },
  "p10-p90": {
    name: SIMULATION_BAND_NAMES["p10-p90"],
    share: "Four-fifths",
    tail: "a tenth",
    view: "Includes moderately good and bad scenarios.",
  },
  "p5-p95": {
    name: SIMULATION_BAND_NAMES["p5-p95"],
    share: "Nine-tenths",
    tail: "a twentieth",
    view: "Widest view.",
  },
} as const;

/** The bands narrowest first, as the chart's toggle lists them. */
export const SIMULATION_BAND_ORDER = ["p25-p75", "p10-p90", "p5-p95"] as const;
