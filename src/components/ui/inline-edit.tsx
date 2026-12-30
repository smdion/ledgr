"use client";

import { useState, useRef, useEffect, type KeyboardEvent } from "react";
import { toast } from "@/lib/hooks/use-toast";

type InlineEditProps = {
  value: string;
  onSave: (newValue: string) => void;
  /** Format for display (when not editing). Defaults to identity. */
  formatDisplay?: (value: string) => string;
  /** Parse input before saving (e.g., strip $ and commas). A `number` input needs none for
   *  its sign or digits: the browser gives a valid number or "". */
  parseInput?: (raw: string) => string;
  /** Input type. Default: 'text'. `dollars` is an amount of 0 or more, saved as typed: one
   *  finer than a cent, which a money column would round, is refused with a message. */
  type?: "text" | "number" | "dollars";
  /** The least number the field takes: a lower one saves nothing. */
  min?: number;
  /** CSS class for the display span */
  className?: string;
  /** Whether editing is allowed. Default: true */
  isEditable?: boolean;
  /** Ellipsize the displayed value instead of letting it push its
   *  container wider. Opt-in — for tight rows (e.g. a profile list) where
   *  a long value must yield space to its siblings. */
  truncate?: boolean;
  /** Hide the pencil icon where a section-level `EditLockToggle` already signals editability.
   *  Click-to-edit still works. */
  hideEditIcon?: boolean;
  /** What the value is, for screen readers (e.g. "Bonus percent"). */
  ariaLabel?: string;
};

/**
 * Inline edit component — click to edit, Enter/blur to save, Escape to cancel.
 * Used on display pages to allow quick value changes without navigating to settings.
 */
export function InlineEdit({
  value,
  onSave,
  formatDisplay,
  parseInput,
  type = "text",
  min = type === "dollars" ? 0 : -Infinity,
  className = "",
  isEditable = true,
  truncate = false,
  hideEditIcon = false,
  ariaLabel,
}: InlineEditProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);
  // An edit ends once, by save or cancel: a blur after Enter or Escape
  // reaches the same render's handlers and must not save (again).
  const ended = useRef(false);
  // The text the edit opened with: leaving it unchanged saves nothing.
  const opened = useRef(value);
  // A key ends the edit with focus in the field, which then goes away: the
  // value takes it back. A blur has already put focus where the user wanted.
  const buttonRef = useRef<HTMLButtonElement>(null);
  const endedByKey = useRef(false);

  useEffect(() => {
    if (editing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else if (endedByKey.current) {
      endedByKey.current = false;
      buttonRef.current?.focus();
    }
  }, [editing]);

  // Sync external value changes to draft state
  useEffect(() => {
    if (!editing) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- sync external data to local state
      setDraft(value);
    }
  }, [value, editing]);

  const save = () => {
    if (ended.current) return;
    ended.current = true;
    const parsed = parseInput ? parseInput(draft) : draft;
    const changed = draft !== opened.current && parsed !== value;
    const number = Number(parsed);
    if (changed && !(number < min)) {
      if (type === "dollars" && Number(number.toFixed(2)) !== number)
        toast.error("Enter at most 2 decimals.");
      else onSave(parsed);
    }
    setEditing(false);
  };

  const cancel = () => {
    ended.current = true;
    setDraft(value);
    setEditing(false);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" && e.key !== "Escape") return;
    e.preventDefault();
    endedByKey.current = true;
    if (e.key === "Enter") save();
    else cancel();
  };

  if (!isEditable) {
    const display = formatDisplay ? formatDisplay(value) : value;
    return (
      <span className={`${truncate ? "block truncate" : ""} ${className}`}>
        {display}
      </span>
    );
  }

  if (editing) {
    return (
      <input
        ref={inputRef}
        type={type === "text" ? type : "number"}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={handleKeyDown}
        aria-label={ariaLabel}
        className={`bg-surface-primary w-full max-w-[120px] rounded border border-blue-400 px-1.5 py-0.5 text-sm focus:ring-2 focus:ring-blue-300 focus:outline-none dark:focus:ring-blue-600 ${className}`}
      />
    );
  }

  const display = formatDisplay ? formatDisplay(value) : value;
  return (
    <button
      ref={buttonRef}
      type="button"
      onClick={() => {
        ended.current = false;
        opened.current = value;
        setDraft(value);
        setEditing(true);
      }}
      className={`group tap-area relative -mx-1 inline-flex cursor-pointer items-center gap-1 rounded px-1 transition-colors hover:bg-blue-50 ${
        truncate ? "max-w-full min-w-0" : ""
      } ${className}`}
      title="Click to edit"
      aria-label={ariaLabel ? `${ariaLabel}: ${display}` : undefined}
    >
      <span
        className={`${truncate ? "min-w-0 truncate" : ""} ${
          // Without the pencil, a dotted underline says "editable" without
          // taking width — so editable and fixed values still line up.
          hideEditIcon
            ? "decoration-faint underline decoration-dotted underline-offset-4"
            : ""
        }`}
      >
        {display}
      </span>
      {!hideEditIcon && (
        <svg
          className="text-faint h-3 w-3 shrink-0 transition-colors group-hover:text-blue-400"
          fill="none"
          viewBox="0 0 24 24"
          stroke="currentColor"
          strokeWidth={2}
          aria-hidden="true"
        >
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
          />
        </svg>
      )}
    </button>
  );
}
