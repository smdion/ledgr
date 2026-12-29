/**
 * Why a projection or a Simulation can't run, and what each reason tells the household. Kept
 * apart from the engine so a page that only shows the message doesn't bundle the engine.
 */
import { NO_RETURN_RATE_MESSAGE } from "./return-rate-breakpoints";

/** Why a projection can't run: the growth rate table has no row at or below today's age, the
 *  Retirement budget has no spending and no amount typed, or nothing says how the household files. */
export type ProjectionNotConfigured =
  keyof typeof PROJECTION_NOT_CONFIGURED_MESSAGE;

/** What each projection not-configured state tells the household. */
export const PROJECTION_NOT_CONFIGURED_MESSAGE = {
  no_return_rate: NO_RETURN_RATE_MESSAGE,
  no_retirement_budget:
    "Set a Retirement budget first: projections need what you'll spend in retirement.",
  no_filing_status:
    "Set a filing status first: projections need it to work out your tax.",
};

/** Whether a not-configured reason is the projection's, not the Simulation's. */
export const isProjectionNotConfigured = (
  reason: string | null | undefined,
): reason is ProjectionNotConfigured =>
  reason != null && Object.hasOwn(PROJECTION_NOT_CONFIGURED_MESSAGE, reason);

/** Why a Simulation can't run: its preset is missing, there are no asset
 *  classes to draw returns from, no glide path to mix them by age, a
 *  glide-path age off 100%, or correlations no set of returns can have. */
export type SimulationNotConfigured =
  keyof typeof SIMULATION_NOT_CONFIGURED_MESSAGE;

/** What each not-configured state tells the household. */
export const SIMULATION_NOT_CONFIGURED_MESSAGE = {
  no_presets:
    "No simulation preset: the preset this runs on is missing, so the simulation can't run.",
  no_asset_classes:
    "No asset classes: the simulation has no returns to draw from, so it can't run.",
  no_glide_path:
    "No glide path: the profile's glide path has no mix by age, so the simulation can't run.",
  glide_path_mismatch:
    "The glide path doesn't add up to 100% at every age (an asset class may be inactive), so the simulation can't run.",
  correlations_not_psd:
    "The asset-class correlations contradict each other (the matrix isn't positive semidefinite), so the simulation can't run.",
};
