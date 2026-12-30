/**
 * Why a projection or a Simulation can't run, and what each reason tells the household. Kept
 * apart from the engine so a page that only shows the message doesn't bundle the engine.
 */

/** Why a Simulation can't run: the profile's growth choice isn't made, it grows at typed rates and
 *  today's age has none, its preset is missing, there are no asset classes to draw returns from, no
 *  glide path to mix them by age, a glide-path age off 100%, or correlations no set of returns can
 *  have. */
export type SimulationNotConfigured =
  keyof typeof SIMULATION_NOT_CONFIGURED_MESSAGE;

/** What each not-configured state tells the household. "This" is the card it shows on: a mix that
 *  can't be used stops the plan and the Simulation alike. */
export const SIMULATION_NOT_CONFIGURED_MESSAGE = {
  no_growth_choice:
    "Choose what this Retirement profile grows at. Until you do, there is no plan to show: neither the plan nor the Simulation can run.",
  no_typed_rates:
    "Type your growth rates by age. This Retirement profile grows at them, and there is none for the primary person's age today. Until there is, neither the plan nor the Simulation can run.",
  no_presets:
    "No simulation preset: the preset this runs on is missing, so this can't run.",
  no_asset_classes:
    "No asset classes: there are no returns to draw from, so this can't run.",
  no_glide_path:
    "No glide path: the profile's glide path has no mix by age, so this can't run.",
  glide_path_mismatch:
    "The glide path doesn't add up to 100% at every age (an asset class may be inactive), so this can't run.",
  correlations_not_psd:
    "The asset-class correlations contradict each other (the matrix isn't positive semidefinite), so this can't run.",
};

/** Why a projection can't run: its growth choice gives no rates, the Retirement budget has no
 *  spending and no amount typed, or nothing says how the household files. */
export type ProjectionNotConfigured =
  keyof typeof PROJECTION_NOT_CONFIGURED_MESSAGE;

/** What each projection not-configured state tells the household. */
export const PROJECTION_NOT_CONFIGURED_MESSAGE = {
  ...SIMULATION_NOT_CONFIGURED_MESSAGE,
  no_retirement_budget:
    "Set a Retirement budget first: projections need what you'll spend in retirement.",
  no_filing_status:
    "Set a filing status first: projections need it to work out your tax.",
};
