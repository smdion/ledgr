/** A year's pay from the household's jobs (at-work.ts `payInYear`), and what it is worked from. */

/** A year's jobs at today's pay, before raises: what the year's pay over it has grown by. Someone
 *  with no job in the year is at their last job's pay. */
export type JobsPay = {
  total: number;
  byPerson: Map<number, number>;
  /** Their federally taxable other pay. */
  otherByPerson: Map<number, number>;
};

/** The run's yearly pay so far: each job's, in `ctx.jobs` order, and each earner's salary change,
 *  grown since it was set (by person id; null: the household's one salary). */
export type PayTrack = {
  byJob: readonly number[];
  typed: ReadonlyMap<number | null, number>;
};

/** A year's pay. In year 0 it is the yearly rate of the months left in the plan. */
export type YearPay = {
  salary: number;
  /** Each one's own; empty with one salary for the household. */
  byPerson: Map<number, number>;
  jobsPay: JobsPay;
  /** `jobsPay.total` less the people with no job held and no salary change this year: the pay the
   *  year's contribution rows are a share of. */
  jobsPayHeld: number;
  /** The earners who aren't at work this year. */
  away: number[];
  /** Nobody with pay is at work: no pay to save from. */
  nobodyAtWork: boolean;
  /** One of `away` has stopped working. Someone whose first job is still to start hasn't: nothing
   *  changed. */
  someoneStopped: boolean;
  /** The people a salary change pays with no job held: it stands for a job nobody entered. */
  paidByHand: number[];
};
