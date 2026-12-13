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

/** The Simulation's half before any run for today's settings. */
export const PLAN_VERDICT_NOT_RUN =
  "No Simulation has run for today's saved settings. The Retirement page's Run button runs it; until then the plan can't be called on track.";
