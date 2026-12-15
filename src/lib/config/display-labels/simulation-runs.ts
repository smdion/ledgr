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

/** The Simulation's bands, each the middle share of its runs, keyed by their percentiles. The
 *  chart, its toggle and legend, the year box, the printed report and the chat name a band
 *  here: `name` in full, `share` on the toggle, `tail` the runs each edge leaves out. */
export const SIMULATION_BANDS = {
  "p25-p75": {
    name: "Middle half of runs",
    share: "Half",
    tail: "a quarter",
    view: "Tightest view, shows the most likely range.",
  },
  "p10-p90": {
    name: "Middle four-fifths of runs",
    share: "Four-fifths",
    tail: "a tenth",
    view: "Includes moderately good and bad scenarios.",
  },
  "p5-p95": {
    name: "Middle nine-tenths of runs",
    share: "Nine-tenths",
    tail: "a twentieth",
    view: "Widest view.",
  },
} as const;

/** The bands narrowest first, as the chart's toggle lists them. */
export const SIMULATION_BAND_ORDER = ["p25-p75", "p10-p90", "p5-p95"] as const;
