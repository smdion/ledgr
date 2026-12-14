/** The chat's Coast FIRE tool: the one Coast FIRE reading the Retirement page words, for the
 *  saved plan, sent as its envelope. It never runs the Simulation. */
import { z } from "zod/v4";
import { coastFireEnvelope } from "@/server/readings/envelopes/coast-fire";
import { ENVELOPE_GUIDE } from "./figures";
import { defineTool } from "./registry";

export const coastFire = defineTool({
  name: "coast_fire",
  description: `Call this for Coast FIRE: the Retirement page's Coast FIRE answer for today's saved plan, the year everyone's contributions could stop (or today). ${ENVELOPE_GUIDE}`,
  input: z.strictObject({}),
  procedure: "projection.readings.getCoastFire",
  // No input: the server builds the saved plan's.
  args: () => undefined,
  shape: coastFireEnvelope,
});
