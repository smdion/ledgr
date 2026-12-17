/**
 * Invented rows for the FI rate tag's tests (restore, SQLite and PostgreSQL
 * migrators): two people (Alex primary), three Retirement Profiles and their
 * settings rows, each holding an Initial Withdrawal Rate.
 */
export const TAG = "0045_v0113_fi_rate";

export const PEOPLE = [
  { id: 1, name: "Alex", primary: true },
  { id: 2, name: "Sam", primary: false },
];

export const PROFILES = [
  { id: 1, name: "Current Retirement" },
  { id: 2, name: "Retire Early" },
  { id: 3, name: "Empty" },
];

/** Profile 1: both people (the primary's rate wins); profile 2: Sam only
 *  (the lowest id's row); profile 3: no rows. */
export const SETTINGS = [
  { id: 1, profileId: 1, personId: 2, withdrawalRate: "0.05" },
  { id: 2, profileId: 1, personId: 1, withdrawalRate: "0.035" },
  { id: 3, profileId: 2, personId: 2, withdrawalRate: "0.045" },
];

/** Each profile's FI rate after the tag, as numbers; null reads the default. */
export const AFTER = [0.035, 0.045, null];

/** The insert's columns besides the ids and the rate. */
export const SETTINGS_COLUMNS = "return_after_retirement, annual_inflation";
export const SETTINGS_VALUES = "'0.05', '0.03'";
