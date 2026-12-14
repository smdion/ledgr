import { HelpTip } from "@/components/ui/help-tip";

/** What the Returns choice means, beside the toolbar's Returns pills. */
export function ReturnsHelpTip() {
  return (
    <HelpTip
      maxWidth={380}
      lines={[
        <span key="table">
          <strong className="text-blue-300">Your table</strong> — A typical run
          grows at your return table&apos;s rate at each age, as the
          fixed-return plan does. The preset sets only how much returns swing.
        </span>,
        <span key="preset">
          <strong className="text-orange-300">Preset&apos;s</strong> — Returns
          come from the preset&apos;s asset classes.
        </span>,
      ]}
    />
  );
}

/** What each Simulation preset is, beside the toolbar's Preset select. */
export function PresetHelpTip() {
  return (
    <HelpTip
      maxWidth={420}
      lines={[
        <span key="det">
          <strong className="text-blue-300">Deterministic</strong> — Single
          fixed-rate projection using your configured return rates. Shows one
          possible future, no randomness.
        </span>,
        <span key="agg">
          <strong className="text-red-300">Aggressive</strong> — Full historical
          returns, 0.9× vol, high equity (95%→35%). Money Guy / Bogleheads
          &quot;age - 20&quot; bonds rule.
        </span>,
        <span key="def">
          <strong className="text-green-300">Default</strong> — Historical
          returns, standard vol, hybrid FIRE glide path (90%→50% floor).
          Vanguard TDF accumulation + Kitces rising equity.
        </span>,
        <span key="con">
          <strong className="text-amber-300">Conservative</strong> —
          Forward-looking returns (~5% equity), +15% vol, heavy bonds (75%→15%).
          Vanguard VCMM / JP Morgan LTCMA.
        </span>,
        <span key="cus">
          <strong className="text-purple-300">Custom</strong> — Your own
          returns, volatility and glide path, with no preset adjustments.
        </span>,
      ]}
    />
  );
}
