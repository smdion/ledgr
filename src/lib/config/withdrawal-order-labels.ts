/** Shown wherever brokerage-first is the discretionary withdrawal order, whether or not
 *  conversions stop below the Medicare surcharge: its 0%-taxed gains still count toward MAGI. */
export const BROKERAGE_FIRST_MAGI_NOTE =
  "Brokerage-first realizes gains sooner. They're taxed at 0% federally, but they count toward the income for Medicare's limits (MAGI), so they can raise the Medicare surcharge (IRMAA) from 65. Before 65 they can cost an ACA subsidy, which Ledgr doesn't price.";

/** What brokerage-first costs, in both "?" tips on the discretionary withdrawal order. */
export const BROKERAGE_FIRST_INCOME =
  "Brokerage-first uses that room up sooner, but a brokerage gain still counts toward the income for Medicare's limits (MAGI), even at 0% federal tax. Roth withdrawals never count toward it.";
