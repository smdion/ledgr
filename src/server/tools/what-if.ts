/** what_if: the saved plan beside a what-if of one lever, at fixed returns, through
 *  `projection.readings.getPlanWhatIf`. It saves nothing and starts no Simulation. */
import {
  WHAT_IF_CALLS_PER_QUESTION,
  WHAT_IF_LEVERS,
} from "@/lib/config/what-if-levers";
import { zWhatIf } from "@/lib/pure/retirement/what-if.schema";
import { z } from "zod/v4";
import { whatIfEnvelope } from "@/server/readings/envelopes/what-if";
import { ENVELOPE_GUIDE } from "./figures";
import { defineTool } from "./registry";

/** The model's input: one lever, as the query takes it. */
const input = z.strictObject({ whatIf: zWhatIf });

const { retireYears, retirementSpending } = WHAT_IF_LEVERS;

export const whatIfTool = defineTool({
  name: "what_if",
  description: `Call this for a what-if of the saved plan: retiring some whole years sooner or later (lever retireYears, years ${retireYears.min} to ${retireYears.max}, not 0), or spending more or less each month in retirement (lever retirementSpending, monthly dollars in today's money, ${retirementSpending.min} to ${retirementSpending.max}, not 0). It runs the saved plan and the what-if at fixed returns and sends both; nothing is saved, and the Simulation doesn't run for a what-if. One lever per call. It can't change saving, returns, inflation or a one-time purchase: say so, and name the Profiles page's Retirement settings for changing the plan itself. Word the result as a what-if, not as advice. ${ENVELOPE_GUIDE}`,
  input,
  procedure: "projection.readings.getPlanWhatIf",
  args: ({ whatIf }) => whatIf,
  shape: whatIfEnvelope,
  perQuestionCap: WHAT_IF_CALLS_PER_QUESTION,
});
