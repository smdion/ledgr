// Where the growth model is edited, for the read-only screens' Edit links: a profile's glide path
// pick and growth choice on Retirement, the system glide paths and the rate table in Settings.
import { settingsHref } from "./settings-sections";

/** The Retirement card's element id. */
export const GROWTH_CARD_ANCHOR = "growth-and-glide-path";

/** The active profile's glide path pick, Custom mix and growth choice. */
export const GROWTH_CARD_HREF = `/retirement#${GROWTH_CARD_ANCHOR}`;

/** The three system glide paths and the growth rate table. */
export const GROWTH_SETTINGS_HREF = settingsHref("taxdata", "returns");
