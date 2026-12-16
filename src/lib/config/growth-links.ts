// Where the growth model is edited, for the read-only screens' Edit links: a profile's glide path
// pick, Custom mix and growth choice in its Retirement profile, the system glide paths and the
// rate table in Settings.
import type { GlidePathKey } from "@/lib/constants/glide-path";
import { profilesHref } from "./profile-tabs";
import { settingsHref } from "./settings-sections";

/** The Retirement profile's growth card's element id. */
export const GROWTH_CARD_ANCHOR = "growth-and-glide-path";

/** The viewed profile's glide path pick, Custom mix and growth choice. */
export const GROWTH_CARD_HREF = `${profilesHref("retirement")}#${GROWTH_CARD_ANCHOR}`;

/** The three system glide paths and the growth rate table. */
export const GROWTH_SETTINGS_HREF = settingsHref("taxdata", "returns");

/** Where a glide path's mix is edited: Custom in its Retirement profile, a system one in Settings. */
export const glidePathMixHref = (glidePath: GlidePathKey) =>
  glidePath === "custom" ? GROWTH_CARD_HREF : GROWTH_SETTINGS_HREF;
