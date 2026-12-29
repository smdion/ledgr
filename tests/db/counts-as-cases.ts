/**
 * Invented budget lines for the "Counts as" tag, held by the restore step and the real migrator on
 * SQLite and PostgreSQL to one list. Each `after` is worked by hand from the stored mapping, or from
 * the default list, which has water under Utilities and education under Personal, as Ramsey's form,
 * and leaves out "Not in Emergency Fund", which mixes giving with saving.
 */
export const CATEGORIES = [
  "Housing",
  "House Upkeep",
  "Water/Sewer",
  "Education",
  "Fun Money",
  "Not in Emergency Fund",
  "Home base",
  "Pets",
] as const;

const DEFAULTS = {
  Housing: "housing",
  "House Upkeep": "housing",
  "Water/Sewer": "utilities",
  Education: "personal",
  "Fun Money": "recreation",
  "Not in Emergency Fund": null,
  "Home base": null,
  Pets: null,
};

const NOTHING = Object.fromEntries(CATEGORIES.map((c) => [c, null]));

/** What Settings stored (null: no row), and what each category's line then counts as. */
export const CASES: readonly (readonly [
  name: string,
  stored: string | null,
  after: Readonly<Record<string, string | null>>,
])[] = [
  ["no saved mapping: the default list", null, DEFAULTS],
  ["a mapping reset to its defaults", "null", DEFAULTS],
  [
    "a saved mapping, with its own water, education and Not in Emergency Fund",
    JSON.stringify({
      Housing: ["Home base", "Water/Sewer"],
      "House Upkeep": ["House Upkeep"],
      Savings: ["Education", "Not in Emergency Fund"],
      Recreation: ["Fun Money"],
    }),
    {
      ...NOTHING,
      "Home base": "housing",
      "Water/Sewer": "housing",
      "House Upkeep": "housing",
      Education: "saving",
      "Not in Emergency Fund": "saving",
      "Fun Money": "recreation",
    },
  ],
  [
    "a category under two names takes the first in the ranges' order",
    JSON.stringify({ "House Upkeep": ["Pets"], Personal: ["Pets"] }),
    { ...NOTHING, Pets: "personal" },
  ],
  [
    "a name whose value isn't a list sorts nothing",
    JSON.stringify({ Housing: "Housing", Personal: ["Pets"] }),
    { ...NOTHING, Pets: "personal" },
  ],
];
