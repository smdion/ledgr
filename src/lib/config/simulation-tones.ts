/** The classes of each tone, by where a rate shows: the hero's ring and its label, the strategy
 *  comparison's table cells, and the dashboard card's line. `simulation-bar.ts` picks the tone. */
export const SIMULATION_TONE_CLASS = {
  green: {
    ring: "stroke-green-500",
    ringText: "text-green-500",
    tableText: "text-green-400",
    cardText: "text-green-700",
  },
  amber: {
    ring: "stroke-yellow-500",
    ringText: "text-yellow-500",
    tableText: "text-yellow-400",
    cardText: "text-amber-800",
  },
  red: {
    ring: "stroke-red-500",
    ringText: "text-red-500",
    tableText: "text-red-400",
    cardText: "text-red-700",
  },
} as const;
