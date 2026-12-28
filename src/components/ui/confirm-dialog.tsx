"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Button } from "./button";
import { Callout } from "./callout";
import { Modal } from "./modal";
import { maskAmountsInText } from "@/lib/utils/format";

// ---------------------------------------------------------------------------
// State types
// ---------------------------------------------------------------------------

type ConfirmState = {
  mode: "confirm";
  message: string;
  /** The action's words: the dialog's title line and its confirm button. */
  actionLabel?: string;
  tone: ConfirmTone;
  resolve: (value: boolean) => void;
};

/** The confirm button's look: red for a delete or other loss, primary for an action that loses nothing. */
type ConfirmTone = "danger" | "primary";

type PromptState = {
  mode: "prompt";
  message: string;
  placeholder?: string;
  /** Pre-filled, editable starting value (distinct from `placeholder`,
   *  which is only hint text and isn't submitted on an empty Enter). */
  defaultValue?: string;
  resolve: (value: string | null) => void;
};

/** Confirm gated on a bulleted list of changes (e.g. "here's what will
 *  change if you proceed") — amber warning style, in dialog form. */
type ConfirmDiffState = {
  mode: "confirmDiff";
  message: string;
  lines: string[];
  confirmLabel?: string;
  resolve: (value: boolean) => void;
};

type DialogState = ConfirmState | PromptState | ConfirmDiffState | null;

let globalSetState: ((state: DialogState) => void) | null = null;

// ---------------------------------------------------------------------------
// Imperative APIs
// ---------------------------------------------------------------------------

/**
 * Imperative confirm API — drop-in replacement for window.confirm().
 * Returns a Promise<boolean> that resolves when the user clicks Confirm or Cancel.
 */
export function confirm(
  message: string,
  actionLabel?: string,
  tone: ConfirmTone = "danger",
): Promise<boolean> {
  if (!globalSetState)
    throw new Error(
      "ConfirmDialog not mounted — ensure <ConfirmDialog /> is in the app shell.",
    );
  return new Promise((resolve) => {
    globalSetState!({ mode: "confirm", message, actionLabel, tone, resolve });
  });
}

/**
 * Imperative confirm for a change list, shown as an amber bulleted list. Returns a
 * Promise<boolean> like confirm().
 */
export function confirmWithDiff(
  message: string,
  lines: string[],
  confirmLabel?: string,
): Promise<boolean> {
  if (!globalSetState)
    throw new Error(
      "ConfirmDialog not mounted — ensure <ConfirmDialog /> is in the app shell.",
    );
  return new Promise((resolve) => {
    globalSetState!({
      mode: "confirmDiff",
      message,
      lines,
      confirmLabel,
      resolve,
    });
  });
}

/**
 * Imperative prompt API — drop-in replacement for window.prompt().
 * Returns a Promise<string | null> (null if cancelled).
 */
export function promptText(
  message: string,
  placeholder?: string,
  defaultValue?: string,
): Promise<string | null> {
  if (!globalSetState)
    throw new Error(
      "ConfirmDialog not mounted — ensure <ConfirmDialog /> is in the app shell.",
    );
  return new Promise((resolve) => {
    globalSetState!({
      mode: "prompt",
      message,
      placeholder,
      defaultValue,
      resolve,
    });
  });
}

// ---------------------------------------------------------------------------
// Dialog component — mount once in app shell
// ---------------------------------------------------------------------------

export function ConfirmDialog() {
  const [state, setState] = useState<DialogState>(null);
  const actionRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  // Register global setter
  useEffect(() => {
    globalSetState = setState;
    return () => {
      globalSetState = null;
    };
  }, []);

  const handleCancel = useCallback(() => {
    if (!state) return;
    if (state.mode === "confirm" || state.mode === "confirmDiff")
      state.resolve(false);
    else state.resolve(null);
    setState(null);
  }, [state]);

  const handleConfirm = useCallback(() => {
    if (!state) return;
    if (state.mode === "confirm" || state.mode === "confirmDiff") {
      state.resolve(true);
    } else {
      const val = inputRef.current?.value.trim() ?? "";
      state.resolve(val || null);
    }
    setState(null);
  }, [state]);

  // Focus on open
  useEffect(() => {
    if (!state) return;
    if (state.mode === "prompt") {
      // Small delay to let the input render
      requestAnimationFrame(() => inputRef.current?.select());
    } else {
      actionRef.current?.focus();
    }
  }, [state]);

  if (!state) return null;
  const action =
    state.mode === "confirm"
      ? (state.actionLabel ?? "Confirm")
      : state.mode === "confirmDiff"
        ? (state.confirmLabel ?? "Switch anyway")
        : "OK";

  return (
    <Modal
      onClose={handleCancel}
      role="alertdialog"
      labelledBy="confirm-dialog-message"
      className={`bg-surface-primary mx-4 w-full rounded-lg border p-5 shadow-xl ${
        state.mode === "confirmDiff" ? "max-w-md" : "max-w-sm"
      }`}
    >
      {(state.mode === "confirmDiff" ||
        (state.mode === "confirm" && state.actionLabel)) && (
        <p className="text-primary mb-1.5 text-base font-semibold">{action}</p>
      )}
      <p id="confirm-dialog-message" className="text-secondary mb-4 text-sm">
        {maskAmountsInText(state.message)}
      </p>

      {state.mode === "confirmDiff" && (
        <Callout tone="warn" className="mb-4 max-h-64 overflow-y-auto">
          <ul className="list-inside list-disc space-y-0.5">
            {state.lines.map((line) => (
              <li key={line}>{maskAmountsInText(line)}</li>
            ))}
          </ul>
        </Callout>
      )}

      {state.mode === "prompt" && (
        <input
          aria-labelledby="confirm-dialog-message"
          ref={inputRef}
          type="text"
          defaultValue={state.defaultValue}
          placeholder={state.placeholder}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleConfirm();
            }
          }}
          className="border-strong bg-surface-primary text-primary mb-4 w-full rounded-md border px-3 py-2 text-sm focus:border-transparent focus:ring-2 focus:ring-blue-500 focus:outline-none"
        />
      )}

      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={handleCancel}>
          Cancel
        </Button>
        <Button
          ref={actionRef}
          variant={state.mode === "confirm" ? state.tone : "primary"}
          onClick={handleConfirm}
        >
          {action}
        </Button>
      </div>
    </Modal>
  );
}
