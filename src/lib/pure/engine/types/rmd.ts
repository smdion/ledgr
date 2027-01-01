// A year's RMDs as its row reports them.

/** One owner's RMD: `amount = priorYearEndTradBalance / divisor` (`getRmdFactor` for `age`:
 *  Table III, or Table II for a spouse over 10 years younger); undefined below the table. */
export type OwnerRmd = {
  personId: number;
  personName: string;
  amount: number;
  divisor?: number;
  priorYearEndTradBalance?: number;
  age?: number;
};

/** A working year's RMDs, taken before withdrawals start: each owner's, in full. */
export type WorkingYearRmd = {
  amount: number;
  byPerson: OwnerRmd[];
  /** The RMD's money past the year's need and the draw's cost, and what of it was reinvested
   *  in Retirement brokerages (0 under "spend"). */
  excessAmount: number;
  reinvested: number;
};
