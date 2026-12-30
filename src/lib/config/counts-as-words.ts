/**
 * The words in a budget line's name that suggest what it counts as, from what Dave Ramsey's
 * "Monthly Cash Flow Plan" lists in each category (CALCULATIONS HH-31) and everyday names for the
 * same things. Only a suggestion: nothing is saved until somebody accepts it.
 *
 * The first entry with a word in the name wins, so the narrower ones come first: "Car insurance"
 * is insurance and "Pet food" is personal. A word that fits two categories, such as "gas", is
 * left out.
 */
import type { CountsAs } from "./enum-values";

export const COUNTS_AS_WORDS: readonly (readonly [
  countsAs: CountsAs,
  words: readonly string[],
])[] = [
  ["insurance", ["insurance"]],
  [
    "debts",
    [
      "car payment",
      "credit card",
      "credit cards",
      "debt",
      "debts",
      "loan",
      "loans",
    ],
  ],
  [
    "saving",
    [
      "saving",
      "savings",
      "emergency fund",
      "retirement",
      "college fund",
      "investing",
      "investment",
      "investments",
    ],
  ],
  [
    "giving",
    ["giving", "tithe", "tithes", "charity", "church", "donation", "donations"],
  ],
  ["clothing", ["clothes", "clothing", "laundry", "shoes"]],
  [
    "medical",
    [
      "medical",
      "medicine",
      "medication",
      "medications",
      "prescriptions",
      "pharmacy",
      "doctor",
      "dentist",
      "dental",
      "optometrist",
      "eye care",
    ],
  ],
  [
    "personal",
    [
      "child care",
      "childcare",
      "daycare",
      "babysitter",
      "toiletries",
      "cosmetics",
      "hair",
      "haircut",
      "haircuts",
      "self care",
      "personal care",
      "education",
      "tuition",
      "school",
      "subscription",
      "subscriptions",
      "gift",
      "gifts",
      "pet",
      "pets",
      "vet",
    ],
  ],
  [
    "recreation",
    [
      "entertainment",
      "vacation",
      "vacations",
      "travel",
      "trip",
      "trips",
      "movies",
      "hobbies",
      "fun money",
    ],
  ],
  [
    "utilities",
    [
      "electric",
      "electricity",
      "natural gas",
      "water",
      "sewer",
      "trash",
      "phone",
      "phones",
      "internet",
      "cable",
      "utilities",
    ],
  ],
  [
    "food",
    [
      "food",
      "grocery",
      "groceries",
      "restaurant",
      "restaurants",
      "dining out",
      "eating out",
    ],
  ],
  [
    "transportation",
    ["fuel", "car", "cars", "auto", "parking", "tires", "oil change"],
  ],
  [
    "housing",
    [
      "mortgage",
      "rent",
      "property tax",
      "property taxes",
      "hoa",
      "home repair",
      "home repairs",
      "home maintenance",
      "home improvement",
      "lawn",
      "garden",
    ],
  ],
];
