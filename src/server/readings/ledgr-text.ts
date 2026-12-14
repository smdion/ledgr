/**
 * Text Ledgr wrote, branded so text a person typed can't pose as it. Only the readings'
 * envelope builder, their mappers and meanings may brand text (.dependency-cruiser.mjs
 * "ledgr-text-from-readings-only"); everything else takes the type.
 */
declare const LEDGR_TEXT: unique symbol;
/** Text Ledgr wrote. Branded, so text a person typed can't pose as it. */
export type LedgrText = string & { readonly [LEDGR_TEXT]: true };

/** `text` as Ledgr's own: only for Ledgr's constants and its formatters' output. */
export function ledgr(text: string): LedgrText {
  // eslint-disable-next-line @typescript-eslint/consistent-type-assertions -- the brand marks Ledgr's own text; callers pass constants and formatter output only
  return text as LedgrText;
}

/** Where a person can enter or see something: a page, a card on it, and a field. */
export const where = (page: string, card: string, field?: string) => ({
  page: ledgr(page),
  card: ledgr(card),
  ...(field !== undefined && { field: ledgr(field) }),
});
