import type {
  GlidePathKey,
  SystemGlidePathKey,
} from "@/lib/constants/glide-path";

/** What each pick runs on. `mixFrom`: whose rows give its mix, a built-in's or the profile's own.
 *  `growsAt`: what the plan and a typical Simulation run grow at, the mix's own returns, the Money
 *  Guy rule's one rate, or the rates the household typed by age. */
export const GLIDE_PATH_PICKS = {
  aggressive: { mixFrom: "aggressive", growsAt: "mix" },
  default: { mixFrom: "default", growsAt: "mix" },
  conservative: { mixFrom: "conservative", growsAt: "mix" },
  moneyGuy: { mixFrom: "default", growsAt: "rule" },
  custom: { mixFrom: "profile", growsAt: "mix" },
  typedRates: { mixFrom: "default", growsAt: "typed" },
} as const satisfies Record<
  GlidePathKey,
  {
    mixFrom: SystemGlidePathKey | "profile";
    growsAt: "mix" | "rule" | "typed";
  }
>;

/** The picks that grow at rates of their own, not at their mix's returns. */
export type OwnRatePick = {
  [K in GlidePathKey]: (typeof GLIDE_PATH_PICKS)[K]["growsAt"] extends "mix"
    ? never
    : K;
}[GlidePathKey];

export const isOwnRatePick = (key: GlidePathKey): key is OwnRatePick =>
  GLIDE_PATH_PICKS[key].growsAt !== "mix";
