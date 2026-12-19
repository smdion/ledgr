// The plan verdict reading's sentence for each verdict. The printed report heads its summary
// with the first two.

export const PLAN_VERDICT_SENTENCES = {
  onTrack: "Your projection is on track",
  needsAttention: "Your projection needs attention",
  waitsForSimulation:
    "The Projection holds at average returns. Whether the plan is on track waits for a Simulation run for today's settings; the Retirement page's Run button starts it",
  simulationNotSetUp:
    "The Projection holds at average returns. Whether the plan is on track needs the Simulation, which isn't set up yet",
  notConfigured: "The Projection isn't set up yet",
} as const;

/** Every reading's Simulation answer before any run for today's saved settings, for a surface
 *  without the page's Run button. */
export const SIMULATION_NOT_RUN =
  "The Simulation hasn't run for today's saved settings; the Retirement page's Run button runs it";
