import type {
  GlidePathKey,
  SystemGlidePathKey,
} from "@/lib/constants/glide-path";

/** What each pick runs on. `mixFrom`: whose rows give its mix, a built-in's or the profile's own.
 *  `growsAt`: what the plan and a typical Simulation run grow at, the mix's own returns or the
 *  Money Guy rule's yearly rates. */
export const GLIDE_PATH_PICKS = {
  aggressive: { mixFrom: "aggressive", growsAt: "mix" },
  default: { mixFrom: "default", growsAt: "mix" },
  conservative: { mixFrom: "conservative", growsAt: "mix" },
  moneyGuy: { mixFrom: "default", growsAt: "rule" },
  custom: { mixFrom: "profile", growsAt: "mix" },
} as const satisfies Record<
  GlidePathKey,
  { mixFrom: SystemGlidePathKey | "profile"; growsAt: "mix" | "rule" }
>;
