"use client";

import { moveChoice, rovingTabIndex } from "./arrow-keys";

const TRAY_ON = "bg-surface-primary text-primary font-medium shadow-sm";
const TRAY_OFF = "text-muted hover:text-secondary";

/**
 * Three looks: `bordered`, a box with the chosen option filled, and the
 * tray, a sunk strip with the chosen option raised, in two sizes.
 */
const LOOKS = {
  /** The Dashboard's contribution period; bonus and extra-paycheck destinations. */
  bordered: {
    group:
      "border-default text-caption inline-flex shrink-0 overflow-hidden rounded-md border",
    option:
      "px-2.5 py-1 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60",
    on: "bg-solid-accent text-on-solid",
    off: "bg-surface-primary text-muted hover:text-primary",
  },
  /** A dense row or card (the Dashboard's emergency-fund budget column). */
  "tray-sm": {
    group: "bg-surface-elevated flex rounded p-0.5",
    option:
      "text-caption rounded px-2 py-0.5 transition-colors disabled:cursor-not-allowed disabled:opacity-60",
    on: TRAY_ON,
    off: TRAY_OFF,
  },
  /** A page's or a panel's own choice. */
  "tray-md": {
    group: "bg-surface-elevated inline-flex gap-0.5 rounded p-0.5",
    option: "rounded px-2.5 py-1 text-xs transition-colors",
    on: TRAY_ON,
    off: TRAY_OFF,
  },
} as const;

export type SegmentedLook = keyof typeof LOOKS;

/**
 * The classes a look gives its group and an option; tests compare them.
 * `fill` spreads the options over the group's whole width.
 */
export function segmentedClasses(
  look: SegmentedLook,
  selected: boolean,
  fill = false,
) {
  const l = LOOKS[look];
  const option = `${l.option} ${selected ? l.on : l.off}`;
  return fill
    ? { group: `${l.group} w-full`, option: `flex-1 ${option}` }
    : { group: l.group, option };
}

/**
 * The one control for choosing between a few options. Arrow keys, Home and
 * End move the choice; Tab reaches only the chosen option, or the first.
 * A null `value` is a choice not made yet: no option is chosen.
 * `reselect` also calls onChange on a click on the chosen option.
 */
export function SegmentedControl<T extends string | number>({
  value,
  options,
  onChange,
  disabled,
  ariaLabel,
  look = "bordered",
  fill = false,
  reselect = false,
}: {
  value: T | null;
  options: readonly { value: T; label: string; title?: string }[];
  onChange: (value: T) => void;
  disabled?: boolean;
  ariaLabel: string;
  look?: SegmentedLook;
  fill?: boolean;
  reselect?: boolean;
}) {
  const values = options.map((o) => o.value);
  const chosen = value === null ? -1 : values.indexOf(value);
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={segmentedClasses(look, false, fill).group}
    >
      {options.map((o, i) => {
        const selected = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={selected}
            tabIndex={rovingTabIndex(chosen, i)}
            title={o.title}
            disabled={disabled}
            onClick={() => (reselect || !selected) && onChange(o.value)}
            onKeyDown={(e) =>
              !disabled &&
              moveChoice(e, values, i, onChange, { vertical: true })
            }
            className={segmentedClasses(look, selected, fill).option}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
