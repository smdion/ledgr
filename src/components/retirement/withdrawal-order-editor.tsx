"use client";

/**
 * Account-order control for the saved `withdrawalOrder` the engine reads.
 */
import { AccountBadge } from "@/components/ui/account-badge";
import {
  getDisplayConfig,
  type AccountCategory,
} from "@/lib/config/account-types";

export function WithdrawalOrderEditor({
  order,
  onChange,
  disabled,
}: {
  order: AccountCategory[];
  onChange: (order: AccountCategory[]) => void;
  disabled?: boolean;
}) {
  function swapWithPrevious(index: number) {
    if (disabled) return;
    const next = [...order];
    [next[index - 1], next[index]] = [next[index]!, next[index - 1]!];
    onChange(next);
  }

  return (
    <div className="flex flex-wrap items-center gap-1">
      {order.map((cat, index) => (
        <span key={cat} className="flex items-center gap-0.5">
          {index > 0 && <span className="text-faint mx-0.5">&rarr;</span>}
          <AccountBadge type={cat} />
          {index > 0 && (
            <button
              type="button"
              onClick={() => swapWithPrevious(index)}
              disabled={disabled}
              className="text-faint p-0.5 hover:text-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
              title={`Move ${getDisplayConfig(cat).displayLabel} left`}
            >
              <svg
                className="h-3 w-3"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M15 19l-7-7 7-7"
                />
              </svg>
            </button>
          )}
        </span>
      ))}
    </div>
  );
}
