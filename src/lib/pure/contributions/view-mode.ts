import type { AccountMoney } from "./account-money-shares";

/** Which figures a paycheck or contribution view shows: the projected
 *  year, the blended year (salary changes included) or the year to date. */
export type ViewMode = "projected" | "blended" | "ytd";

/** A card's extra payday money (extra-payday-money.ts) in each view that holds some. */
export type ExtraPayday = Partial<Record<ViewMode, AccountMoney>>;
