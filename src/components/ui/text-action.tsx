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
  "aria-label": ariaLabel,
  disabled,
  className = "",
  children,
}: {
  tone: keyof typeof TONES;
  onClick: () => void;
  /** The hover text, for an action whose words are short. */
  title?: string;
  /** The full name, for an action whose words don't say what it acts on. */
  "aria-label"?: string;
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={title}
      aria-label={ariaLabel}
      disabled={disabled}
      className={`text-caption disabled:opacity-50 ${TONES[tone]} ${className}`}
    >
      {children}
    </button>
  );
}
