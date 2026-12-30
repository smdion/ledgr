/** What a page or card that doesn't follow the header's View buttons says when one is pressed. */
export const VIEW_NOTES = {
  advice: "The view buttons don't change these.",
  alreadyPaid: "A What-If can't change what is already paid.",
  fullYear: "A full year's figures. The view buttons don't change them.",
  fullYearRate: "A full year at today's rate.",
  milestones:
    "Judged on a full year at today's rate. The view buttons don't change it.",
  monthly: "Monthly figures. The view buttons don't change them.",
  plan: "This is your plan. The view buttons don't change it.",
  recordedYear:
    "This year's contributions are the money in so far. The view buttons change only the comparison between years.",
  yearTax:
    "Your expected tax for the whole year. The view buttons don't change it.",
} as const;

/** Before What-If's money so far; `pickedYear` when another tax year is picked. */
export const soFarLabel = (pickedYear: number | undefined) =>
  pickedYear === undefined ? "So far this year:" : `So far in ${pickedYear}:`;

/** Beside the yearly limits, in every view: Projected can plan more than the room it shows. */
export const ROOM_COUNTS_MONEY_IN =
  "Room under a yearly limit counts the money already in.";
