/**
 * The button looks, shared by `Button`, `IconButton` and `ButtonLink`. Every
 * button is `rounded`; a filled look reads the solid tokens.
 */
const RING = "focus-visible:ring-2 focus-visible:ring-blue-500/50";

export const VARIANTS = {
  primary: `bg-solid-accent text-on-solid hover:bg-solid-accent-hover ${RING}`,
  secondary: `bg-surface-elevated text-secondary border border-input-border hover:bg-surface-strong ${RING}`,
  ghost: "text-muted hover:text-primary hover:bg-surface-elevated",
  /** A dialog's destructive confirm. */
  danger: `bg-solid-danger text-on-solid hover:bg-solid-danger-hover focus-visible:ring-2 focus-visible:ring-red-500/50`,
  /** Delete or Remove in a list or row: red text, a red tint on hover. */
  "danger-ghost": "text-red-600 hover:bg-red-50 hover:text-red-700",
} as const;

const SIZES = {
  xs: "px-1.5 py-0.5 text-xs",
  sm: "px-3 py-1 text-sm",
  md: "px-3 py-1.5 text-sm",
} as const;

/** A square button that holds one icon: 22px at xs, 28px at sm. */
const ICON_SIZES = {
  xs: "h-5.5 w-5.5 text-xs",
  sm: "h-7 w-7 text-sm",
} as const;

export type ButtonVariant = keyof typeof VARIANTS;
export type ButtonSize = keyof typeof SIZES;
export type IconButtonSize = keyof typeof ICON_SIZES;

const BASE =
  "inline-flex items-center justify-center gap-1.5 rounded font-medium transition-colors disabled:pointer-events-none disabled:opacity-50";

/** The classes of a button in one look and size. */
export function buttonClasses(variant: ButtonVariant, size: ButtonSize) {
  return `${BASE} ${VARIANTS[variant]} ${SIZES[size]}`;
}

/** The classes of an icon-only button. */
export function iconButtonClasses(
  variant: "ghost" | "danger-ghost",
  size: IconButtonSize,
) {
  return `${BASE} shrink-0 ${VARIANTS[variant]} ${ICON_SIZES[size]}`;
}
