import { useId } from "react";

/** Shared pill button for toolbar/control bar toggles. */
export function PillBtn({
  active,
  onClick,
  label,
  disabled = false,
  title,
  size = "sm",
  tone = "neutral",
}: {
  active: boolean;
  onClick: () => void;
  label: string;
  disabled?: boolean;
  /** Shown on hover — required reading when `disabled` explains why. */
  title?: string;
  /** "lg" marks a PRIMARY control (e.g. Scenario, Chart type), bigger and
   *  bolder than the "sm" default so the eye has an obvious entry point. */
  size?: "sm" | "lg";
  /** Active-state color matching a primary control's zone (compute = blue,
   *  display = amber). Secondary controls stay "neutral" so the zone accent
   *  isn't repeated on every pill. */
  tone?: "neutral" | "compute" | "display";
}) {
  const sizeClasses =
    size === "lg"
      ? "px-3.5 py-1.5 text-label font-semibold"
      : "px-2 py-1 text-caption font-medium";
  const activeClasses =
    tone === "compute"
      ? "bg-solid-accent text-on-solid shadow-sm"
      : tone === "display"
        ? "bg-solid-warning text-on-solid shadow-sm"
        : "bg-surface-primary text-primary shadow-sm border";
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`rounded transition-colors ${sizeClasses} ${
        disabled
          ? "text-faint cursor-not-allowed"
          : active
            ? activeClasses
            : "text-muted hover:text-secondary"
      }`}
    >
      {label}
    </button>
  );
}

/** Pill button group container. */
function PillGroup({
  children,
  size = "sm",
}: {
  children: React.ReactNode;
  size?: "sm" | "lg";
}) {
  return (
    <div
      className={`bg-surface-primary/60 inline-flex max-w-full flex-wrap rounded-md border ${size === "lg" ? "gap-0.5 p-1" : "p-0.5"}`}
    >
      {children}
    </div>
  );
}

/** A switch as an On and an Off pill. */
export function OnOffPills({
  on,
  set,
  ...rest
}: { on: boolean; set: (on: boolean) => void } & Pick<
  Parameters<typeof PillBtn>[0],
  "disabled" | "title"
>) {
  return (
    <>
      <PillBtn active={on} onClick={() => set(true)} label="On" {...rest} />
      <PillBtn active={!on} onClick={() => set(false)} label="Off" {...rest} />
    </>
  );
}

/** Labeled pill group with optional divider before it. */
export function LabeledPillGroup({
  label,
  children,
  helpTip,
  size = "sm",
}: {
  label: string;
  children: React.ReactNode;
  helpTip?: React.ReactNode;
  size?: "sm" | "lg";
}) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span
        className={`font-medium whitespace-nowrap uppercase ${size === "lg" ? "text-caption text-secondary" : "text-caption text-faint"}`}
      >
        {label}
        {helpTip}
      </span>
      <PillGroup size={size}>{children}</PillGroup>
    </div>
  );
}

/** Labeled `<select>` matching `LabeledPillGroup`'s visual weight, so a
 *  native select reads as a grouped control rather than a bare dropdown. */
export function LabeledSelect({
  label,
  helpTip,
  value,
  onChange,
  title,
  disabled = false,
  children,
}: {
  label: string;
  helpTip?: React.ReactNode;
  value: string | number;
  onChange: (e: React.ChangeEvent<HTMLSelectElement>) => void;
  title?: string;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex items-center gap-1.5">
      <label
        htmlFor={`${id}-select`}
        className="text-caption text-faint font-medium whitespace-nowrap uppercase"
      >
        {label}
        {helpTip}
      </label>
      <select
        id={`${id}-select`}
        value={value}
        onChange={onChange}
        title={title}
        disabled={disabled}
        className="text-caption bg-surface-primary/60 text-muted h-6 cursor-pointer rounded border px-1.5 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {children}
      </select>
    </div>
  );
}
