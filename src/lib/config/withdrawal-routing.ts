/** Labels + descriptions for `withdrawalRoutingMode`, for every surface that names it. Always
 *  "Withdrawal Routing" (FROM WHICH accounts), never "Strategy": `withdrawalStrategy`
 *  (withdrawal-strategies.ts) is HOW MUCH to withdraw. */

export const WITHDRAWAL_ROUTING_MODES = [
  "bracket_filling",
  "waterfall",
  "percentage",
] as const;

/** A withdrawal routing mode: the engine's `RoutingMode`. */
export type WithdrawalRoutingMode = (typeof WITHDRAWAL_ROUTING_MODES)[number];

/** The household-wide default when nothing else specifies one: the DB
 *  default of `retirement_settings.withdrawal_routing_mode`, and the
 *  projection form's starting value. */
export const DEFAULT_WITHDRAWAL_ROUTING_MODE: WithdrawalRoutingMode =
  "bracket_filling";

/** A stored mode this version knows, else null (a list match, so an
 *  inherited key such as "constructor" is never one). */
export function knownRoutingMode(
  stored: unknown,
): WithdrawalRoutingMode | null {
  return WITHDRAWAL_ROUTING_MODES.find((mode) => mode === stored) ?? null;
}

/** The mode a stored one runs as: one this version doesn't know runs as the default. */
export function runningRoutingMode(stored: unknown): WithdrawalRoutingMode {
  return knownRoutingMode(stored) ?? DEFAULT_WITHDRAWAL_ROUTING_MODE;
}

export const WITHDRAWAL_ROUTING_MODE_LABELS: Record<
  WithdrawalRoutingMode,
  string
> = {
  bracket_filling: "Bracket Filling",
  waterfall: "Waterfall",
  percentage: "Percentage",
};

/** One clause per mode: the one wording every screen that describes a
 *  mode shows. */
export const WITHDRAWAL_ROUTING_MODE_DESCRIPTIONS: Record<
  WithdrawalRoutingMode,
  string
> = {
  bracket_filling:
    "Tax-optimal: Traditional up to your bracket ceiling, then whichever of Roth, HSA or Brokerage (graduated LTCG) costs less that year. Includes RMDs, SS taxation, Roth conversions, and IRMAA/ACA awareness.",
  waterfall: "Drain accounts in a fixed priority order you set.",
  percentage: "Split withdrawals by fixed percentages across accounts.",
};

/** The Profiles Withdrawal Routing tip, worded by the saved mode: one this version doesn't know
 *  runs as the default (`readStoredRoutingMode`), so the tip describes that one. */
export function savedRoutingTip(stored: string): string {
  const mode = knownRoutingMode(stored) ?? DEFAULT_WITHDRAWAL_ROUTING_MODE;
  return `Which accounts fund a year's withdrawal. Your spending strategy above decides how much. ${WITHDRAWAL_ROUTING_MODE_LABELS[mode]}: ${WITHDRAWAL_ROUTING_MODE_DESCRIPTIONS[mode]} This is your saved setting. The Retirement page's Configure toggle can change it for one session without changing what's saved here.`;
}
