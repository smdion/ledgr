"use client";

import { useState } from "react";
import { SlidePanel } from "@/components/ui/slide-panel";
import { STATUS_COLORS } from "@/lib/utils/colors";
import { buttonClasses } from "@/components/ui/button-looks";
import {
  WITHDRAWAL_STRATEGY_CONFIG,
  type WithdrawalStrategyType,
} from "@/lib/config/withdrawal-strategies";
import { strategyGuideText } from "@/lib/config/strategy-guide-text";
import { LIFETIME_STABILITY_TIPS } from "@/lib/config/display-labels/simulation-results";

// ---------------------------------------------------------------------------
// Exported components — generic renderers that read the config shape
// ---------------------------------------------------------------------------

/** Button that opens the strategy guide panel. */
export function StrategyGuideButton({ className }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={className ?? buttonClasses("secondary", "xs")}
      >
        Strategy Guide →
      </button>
      <StrategyGuidePanel open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** The strategy guide slide panel — reads all content from WithdrawalStrategyConfig. */
function StrategyGuidePanel({
  open,
  onClose,
  activeStrategy,
}: {
  open: boolean;
  onClose: () => void;
  activeStrategy?: string | null;
}) {
  const keys = Object.keys(
    WITHDRAWAL_STRATEGY_CONFIG,
  ) as WithdrawalStrategyType[];

  return (
    <SlidePanel
      isOpen={open}
      onClose={onClose}
      title="Withdrawal Strategy Guide"
    >
      <p className="text-secondary mb-6 text-sm">
        Each strategy makes a different tradeoff between income stability,
        making your investments last, and spending flexibility. There is no
        single best choice — it depends on your priorities.
      </p>

      <div className="space-y-6">
        {keys.map((key) => {
          const config =
            WITHDRAWAL_STRATEGY_CONFIG[key as WithdrawalStrategyType];
          const guide = strategyGuideText(key);
          const isActive = key === activeStrategy;
          return (
            <div
              key={key}
              className={`rounded-lg border p-4 ${isActive ? "border-blue-200 bg-blue-50" : "border-default"}`}
            >
              <div className="mb-1.5 flex items-center gap-2">
                <h3 className="text-primary text-sm font-semibold">
                  {config.label}
                </h3>
                {isActive && (
                  <span className="text-micro rounded bg-blue-50 px-1.5 py-0.5 text-blue-700">
                    ACTIVE
                  </span>
                )}
              </div>
              <p className="text-secondary mb-3 text-xs">
                {config.description}
              </p>

              <p className="text-faint mb-2 text-xs">{guide.how}</p>

              <div className="mb-3 grid grid-cols-2 gap-3">
                <div>
                  <h4
                    className={`text-caption mb-1 font-semibold tracking-wider uppercase ${STATUS_COLORS.green.text}`}
                  >
                    Strengths
                  </h4>
                  <ul className="space-y-0.5">
                    {guide.strengths.map((s) => (
                      <li
                        key={s}
                        className="text-label text-secondary flex gap-1"
                      >
                        <span
                          className={`shrink-0 ${STATUS_COLORS.green.text}`}
                        >
                          +
                        </span>
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
                <div>
                  <h4
                    className={`text-caption mb-1 font-semibold tracking-wider uppercase ${STATUS_COLORS.red.text}`}
                  >
                    Weaknesses
                  </h4>
                  <ul className="space-y-0.5">
                    {guide.weaknesses.map((w) => (
                      <li
                        key={w}
                        className="text-label text-secondary flex gap-1"
                      >
                        <span className={`shrink-0 ${STATUS_COLORS.red.text}`}>
                          -
                        </span>
                        {w}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <p className="text-label text-faint">
                <span className="text-secondary font-medium">Best for:</span>{" "}
                {guide.bestFor}
              </p>
              <p className="text-label text-faint mt-1">
                <span className="text-secondary font-medium">
                  Stability note:
                </span>{" "}
                {guide.stabilityNote}
              </p>
            </div>
          );
        })}
      </div>

      <div className="bg-surface-elevated text-faint mt-6 rounded-lg p-3 text-xs">
        <p className="text-secondary font-medium">About Lifetime Stability</p>
        {LIFETIME_STABILITY_TIPS.map((tip) => (
          <p key={tip} className="mt-1.5">
            {tip}
          </p>
        ))}
      </div>
    </SlidePanel>
  );
}
