/** The chat's plan verdict tool: the one plan verdict reading for today's saved plan, sent as
 *  its envelope. It reads the last Simulation run and never starts one. */
import { z } from "zod/v4";
import { planVerdictEnvelope } from "@/server/readings/envelopes/plan-verdict";
import { ENVELOPE_GUIDE } from "./figures";
import { defineTool } from "./registry";

export const retirementVerdict = defineTool({
  name: "retirement_verdict",
  description: `Call this first for whether the retirement plan is on track: Ledgr's verdict for today's saved plan. The plan is on track only when the Projection holds and the Simulation clears Ledgr's bar; neither half alone makes it so. ${ENVELOPE_GUIDE}`,
  input: z.strictObject({}),
  procedure: "projection.readings.getPlanVerdict",
  // No input: the server builds the saved plan's.
  args: () => undefined,
  shape: planVerdictEnvelope,
});
