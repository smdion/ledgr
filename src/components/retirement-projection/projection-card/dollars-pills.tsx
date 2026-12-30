/** The Dollars toggle and its help, on every page with a Today's $ view. */
import { HelpTip } from "@/components/ui/help-tip";
import type { DollarBasis } from "@/lib/config/enum-values";
import { PillBtn, LabeledPillGroup } from "@/components/ui/pill-btn";

/** The toggle's name and choices, which the Retirement page's showing line reads too. */
export const DOLLARS_GROUP = "Dollars";
export const DOLLARS_LABELS: Record<DollarBasis, string> = {
  real: "Today's $",
  nominal: "Future $",
};

export function DollarsPills({
  dollarMode,
  setDollarMode,
}: {
  dollarMode: DollarBasis;
  setDollarMode: (mode: DollarBasis) => void;
}) {
  return (
    <LabeledPillGroup
      label={DOLLARS_GROUP}
      helpTip={
        <HelpTip
          lines={[
            "Today's $: what it buys now, with inflation divided out.",
            "Future $: what the statement will say.",
            "A figure that grows slower than inflation shows as falling in Today's $.",
          ]}
        />
      }
    >
      <PillBtn
        active={dollarMode === "real"}
        onClick={() => setDollarMode("real")}
        label={DOLLARS_LABELS.real}
      />
      <PillBtn
        active={dollarMode === "nominal"}
        onClick={() => setDollarMode("nominal")}
        label={DOLLARS_LABELS.nominal}
      />
    </LabeledPillGroup>
  );
}
