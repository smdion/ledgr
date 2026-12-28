import type { ComponentProps, ReactNode } from "react";
import { HelpTip } from "@/components/ui/help-tip";
import { InlineEdit } from "@/components/ui/inline-edit";

/** One Profile settings chip: a faint label with its tip, then the value. Every chip has this
 *  height, padding and type; a long one wraps inside itself. */
export function SettingChip({
  label,
  tip,
  children,
}: {
  label: ReactNode;
  tip?: string;
  children: ReactNode;
}) {
  return (
    <span
      data-chip
      className="border-subtle bg-surface-primary/60 text-caption inline-flex min-h-7 max-w-full flex-wrap items-center gap-x-1.5 rounded-md border px-2 py-0.5 font-medium"
    >
      <span className="text-faint inline-flex items-center font-normal">
        {label}
        {tip && <HelpTip text={tip} />}
      </span>
      {children}
    </span>
  );
}

/** One labelled row of Profile settings chips: the label at the left, above them when narrow. */
export function SettingRow({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex flex-col gap-1 sm:flex-row sm:items-start sm:gap-3"
    >
      <span className="text-caption text-faint w-20 shrink-0 font-medium tracking-wide uppercase sm:pt-1">
        {label}
      </span>
      <div className="flex flex-wrap items-center gap-1.5">{children}</div>
    </div>
  );
}

/** One value per person, with a line between people. Names show only for two or more. */
export function ChipPeople<P extends { personId: number; name: string }>({
  people,
  children,
}: {
  people: readonly P[];
  children: (person: P) => ReactNode;
}) {
  return people.map((p, i) => (
    <span
      key={p.personId}
      className={`inline-flex items-center gap-1 ${i > 0 ? "border-strong ml-0.5 border-l pl-2" : ""}`}
    >
      {people.length > 1 && (
        <span className="text-faint font-normal">{p.name}</span>
      )}
      {children(p)}
    </span>
  ));
}

/** A chip's select: as wide as its picked option and as tall as plain text, so unlocking
 *  doesn't move the chip. The dotted line says it can change, as on `ChipEdit`. */
export const chipSelectCls =
  "field-sizing-content decoration-faint h-5 max-w-full cursor-pointer appearance-none truncate rounded bg-transparent underline decoration-dotted underline-offset-4 hover:bg-blue-50";

/** A chip's value, edited in place. The hidden copy of the shown value (`before:`) holds its
 *  width, and the input fills that space, so opening an edit moves nothing. */
export function ChipEdit(
  props: Omit<ComponentProps<typeof InlineEdit>, "className" | "hideEditIcon">,
) {
  const shown = props.formatDisplay?.(props.value) ?? props.value;
  return (
    <span
      data-shown={shown}
      className="[&>input]:text-caption inline-grid min-w-6 items-center *:[grid-area:1/1] before:invisible before:content-[attr(data-shown)] before:[grid-area:1/1] [&>input]:-mx-1 [&>input]:h-5 [&>input]:w-0 [&>input]:max-w-none [&>input]:min-w-[calc(100%+0.5rem)] [&>input]:[appearance:textfield] [&>input]:px-1 [&>input]:py-0 [&>input::-webkit-inner-spin-button]:appearance-none"
    >
      <InlineEdit {...props} hideEditIcon />
    </span>
  );
}
