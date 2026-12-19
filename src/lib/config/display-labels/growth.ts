/** Settings' switch that centres the Simulation on the growth rate table, its tip, and the note
 *  when its stored value can't be read. */
export const SIMULATION_CENTRE_LABELS = {
  label: "Centre the Simulation on my rate table",
  tip: "On: a typical Simulation run grows at your growth rate table, like the Fixed-return plan. Off: it grows at your glide path's own returns.",
  unreadable:
    "The saved choice to centre the Simulation on your growth rate table can't be read by this version, so the Simulation isn't centred.",
} as const;
