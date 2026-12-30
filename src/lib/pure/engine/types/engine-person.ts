/** One of the household's people, as the engine reads them. */
export type EnginePerson = {
  personId: number;
  birthYear: number;
  /** For rules measured on a half birthday. */
  birthMonth: number;
  /** Whether they're on Medicare Part D: off, the IRMAA charge leaves out
   *  its Part D part for them (`checkHouseholdIrmaa`). */
  medicarePartD: boolean;
  /** The first month of their Medicare, "YYYY-MM"; null or absent: the month they turn 65
   *  (`medicareStartMonth`). */
  medicareStart?: string | null;
};
