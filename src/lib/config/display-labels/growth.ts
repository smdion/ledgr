/** Settings' switch that centres the Simulation on the growth rate table, its tip, and the note
 *  when its stored value can't be read. */
export const SIMULATION_CENTRE_LABELS = {
  label: "Centre the Simulation on my rate table",
  tip: "On: a typical Simulation run grows at your growth rate table, like the Fixed-return plan. Off: it grows at your glide path's own returns.",
  unreadable:
    "The saved choice to centre the Simulation on your growth rate table can't be read by this version, so the Simulation isn't centred.",
} as const;

/** A built-in mix's own lines, beside its published source. `limited`: the ages Fewer stocks holds
 *  Balanced's stocks instead of its own rule's. */
export const BUILT_IN_MIX_TEXT = {
  ownVersion:
    "Your own version. Every profile on this mix gets the same numbers at the same ages.",
  shownFor: (retirementAge: number | null) =>
    retirementAge === null
      ? "Shown for retiring at 65. Each profile's mix follows its own retirement age."
      : `Shown for your active profile, retiring at ${retirementAge}. Each profile's mix follows its own retirement age.`,
  limited: ({ from, to }: { from: number; to: number }) =>
    `${from === to ? `At age ${from}` : `From age ${from} to ${to}`}, Bogle's rule would hold more stocks than Balanced, so this mix holds the same share of stocks as Balanced.`,
  savingYourOwn:
    "Saving makes this your own version. Every profile on this mix then gets these numbers at these ages, whatever its retirement age.",
  goBackTo: (shortName: string) => `Go back to ${shortName}`,
} as const;
