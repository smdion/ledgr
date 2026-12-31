/**
 * Shared Zod schemas for the projection router family (monte-carlo,
 * scenarios, strategy, stress-test, presets).
 */

import {
  accumulationOverrideArraySchema,
  decumulationOverrideArraySchema,
} from "@/lib/pure/engine/types";

export const accumulationOverrideSchema =
  accumulationOverrideArraySchema.optional();
export const decumulationOverrideSchema =
  decumulationOverrideArraySchema.optional();
