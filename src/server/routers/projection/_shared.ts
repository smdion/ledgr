/**
 * Shared Zod schemas for the projection router family (monte-carlo,
 * scenarios, strategy, stress-test, presets).
 */

import { decumulationOverrideArraySchema } from "@/lib/pure/engine/types";
import { accumulationOverrideArraySchema } from "@/server/services/projection/projection-run";

export const accumulationOverrideSchema =
  accumulationOverrideArraySchema.optional();
export const decumulationOverrideSchema =
  decumulationOverrideArraySchema.optional();
