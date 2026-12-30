/** Hides account-number-like digit runs in text a household entered or a bank sent. */

/** Five or more digits, single spaces or dashes allowed between them, not
 *  after "$": engine warnings write amounts so ("$87000"). Known gap: a
 *  name with "$" before an account number passes. */
const DIGIT_RUN = /(?<![\d$])\d(?:[ -]?\d){4,}/g;
/** Digit runs that are dates, not numbers: a calendar day (YYYY-MM-DD) or month (YYYY-MM), a
 *  year with its day or not ("Dec 12 2026"), or a year range. A date and
 *  an hour ("2026 14:05") count only when ":" follows. */
const YEAR = "(?:19|20)\\d{2}";
const DAY = "(?:0?[1-9]|[12]\\d|3[01])";
const DATE = `\\d{4}-(?:0[1-9]|1[0-2])-${DAY}|(?:${DAY} )?${YEAR}`;
const MONTH = `${YEAR}-(?:0[1-9]|1[0-2])`;
const DATE_LIKE = new RegExp(`^(?:${DATE}|${MONTH}|${YEAR}-${YEAR})$`);
const DATE_AND_HOUR = new RegExp(`^(?:${DATE}) (?:[01]?\\d|2[0-3])$`);
const HIDDEN_NUMBER = "[number hidden]";

/** `text` with every account-number-like digit run replaced. */
export function maskNumbers(text: string): string {
  return text.replace(DIGIT_RUN, (run, at: number) =>
    DATE_LIKE.test(run) ||
    (DATE_AND_HOUR.test(run) && text.charAt(at + run.length) === ":")
      ? run
      : HIDDEN_NUMBER,
  );
}
