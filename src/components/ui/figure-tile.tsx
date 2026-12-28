import type { ReactNode } from "react";
import { formatCurrency, TILE_MONEY_DECIMALS } from "@/lib/utils/format";
import { STATUS_COLORS } from "@/lib/utils/colors";
import { HelpTip } from "./help-tip";

/** A boxed figure's frame, no shadow (the Retirement headline cards). */
export const FIGURE_TILE_BOX =
  "border-subtle bg-surface-primary/40 flex flex-col rounded-lg border px-3 py-2.5";
/** A figure's name: an uppercase caption in text-muted. */
export const FIGURE_TILE_LABEL =
  "text-caption text-muted flex items-center gap-0.5 font-medium tracking-wide uppercase";

/** A value's colour: a text token, or a status shown with a mark or a word. */
const VALUE_TONE = {
  primary: "text-primary",
  secondary: "text-secondary",
  faint: "text-faint",
  red: STATUS_COLORS.red.text,
  green: STATUS_COLORS.green.text,
  amber: STATUS_COLORS.amber.text,
} as const;
export type FigureTone = keyof typeof VALUE_TONE;

/** One figure: its name and "?", one value (a number, a date or age, or a
 *  one- or two-word state) and a note. `money` shows an amount in whole
 *  dollars. `boxed` draws the frame, its value one size smaller below sm. */
export function FigureTile({
  name,
  help,
  tip = help && <HelpTip maxWidth={420} lines={[...help]} />,
  note,
  money,
  children,
  boxed = false,
  tone = "primary",
  centered = false,
  footer,
  reading,
}: {
  name: string;
  tip?: ReactNode;
  /** The "?" tip's lines, when `tip` is not given. */
  help?: readonly ReactNode[];
  note?: ReactNode;
  money?: number;
  children?: ReactNode;
  boxed?: boolean;
  tone?: FigureTone;
  /** The value (a ring) and its note sit in the middle of the box. */
  centered?: boolean;
  /** Lines at the box's foot, under the note. */
  footer?: ReactNode;
  /** The readings registry's key for what this tile shows (check:readings). */
  reading?: string;
}) {
  const size = boxed ? "text-lg sm:text-xl" : "text-xl";
  const label = (
    <div className={FIGURE_TILE_LABEL}>
      {name}
      {tip}
    </div>
  );
  const body = (
    <>
      <div
        className={`${VALUE_TONE[tone]} ${size} leading-7 font-semibold tabular-nums`}
      >
        {money === undefined
          ? children
          : formatCurrency(money, TILE_MONEY_DECIMALS)}
      </div>
      {note !== undefined && (
        <div
          className={`text-caption text-muted ${boxed ? "leading-tight" : ""}`}
        >
          {note}
        </div>
      )}
    </>
  );
  if (!boxed)
    return (
      <div data-reading={reading} className="min-w-[7rem]">
        {label}
        {body}
      </div>
    );
  return (
    <div data-reading={reading} className={FIGURE_TILE_BOX}>
      {label}
      <div
        className={`mt-2 flex flex-1 flex-col gap-1 ${centered ? "items-center justify-center" : ""}`}
      >
        {body}
        {footer !== undefined && <div className="mt-auto pt-1">{footer}</div>}
      </div>
    </div>
  );
}
