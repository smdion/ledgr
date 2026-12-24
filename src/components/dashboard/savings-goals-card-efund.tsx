import { formatCurrency } from "@/lib/utils/format";
import {
  EFUND_NEED_TONE,
  efundNeedKind,
  efundNeededLabel,
} from "@/lib/config/display-labels/savings";

/** What the emergency fund still needs, its surplus, or that it's funded. */
export function renderEfundNeeded(efund: { neededAfterRepay: number | null }) {
  const needed = efund.neededAfterRepay;
  const surplus = needed !== null && needed < -0.005 ? -needed : 0;
  return (
    <span className={EFUND_NEED_TONE[efundNeedKind(needed)]}>
      {surplus > 0
        ? `${formatCurrency(surplus)} surplus`
        : efundNeededLabel(needed)}
    </span>
  );
}
