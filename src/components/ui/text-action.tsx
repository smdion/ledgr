"use client";

import type { ReactNode } from "react";
import { VARIANTS } from "./button-looks";

const TONES = {
  /** "Do something here" (+ New, Edit): blue, underlined on hover. */
  link: "font-medium text-blue-600 hover:text-blue-700 hover:underline",
  /** A quiet action (activate, duplicate, reset, show all). */
  muted: "text-muted hover:text-primary hover:underline",
  /** Delete or Remove in a list or row: red text, a red tint on hover. */
  danger: `-mx-1 rounded px-1 ${VARIANTS["danger-ghost"]}`,
} as const;

/** A small text action in a list header or row. */
export function TextAction({
  tone,
  onClick,
  title,
  ariaLabel,
  disabled,
  className = "",
  children,
}: {
  tone: keyof typeof TONES;
  onClick: () => void;
  /** The hover text, for an action whose words are short. */
  title?: string;
  /** The name for an action drawn as a sign (×); also its hover text unless `title` says more. */
  ariaLabel?: string;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title ?? ariaLabel}
      aria-label={ariaLabel}
      disabled={disabled}
      className={`text-caption disabled:opacity-50 ${TONES[tone]} ${className}`}
    >
      {children}
    </button>
  );
}
