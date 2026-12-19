/** What the Retirement page's Projection shows: one parent category's accounts, and the
 *  Simulation band it opens on. */
import type { ParentCategory } from "./account-types";

/** Retirement money only: Portfolio-parented accounts are left out of the page's figures. */
export const RETIREMENT_PAGE_PARENT: ParentCategory = "Retirement";

/** The middle 50% of the Simulation's runs (a year reading's `BandRange`). */
export const RETIREMENT_PAGE_BAND = "p25-p75";
