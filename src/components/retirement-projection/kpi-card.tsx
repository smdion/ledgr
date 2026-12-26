import { HelpTip } from "@/components/ui/help-tip";
import {
  FIGURE_TILE_BOX,
  FIGURE_TILE_LABEL,
} from "@/components/ui/figure-tile";

// ---------------------------------------------------------------------------
// Unified card chrome — matches projection-mc-results.tsx summary bar
// ---------------------------------------------------------------------------

export function KpiCard({
  label,
  tooltip,
  children,
  className = "",
  reading,
}: {
  label: string;
  tooltip?: (string | React.ReactNode)[];
  children: React.ReactNode;
  className?: string;
  /** The readings registry's key for what this card shows (check:readings). */
  reading?: string;
}) {
  return (
    <div data-reading={reading} className={`${FIGURE_TILE_BOX} ${className}`}>
      <div className={FIGURE_TILE_LABEL}>
        {label}
        {tooltip && <HelpTip maxWidth={420} lines={tooltip} />}
      </div>
      <div className="mt-2 flex flex-1 flex-col">{children}</div>
    </div>
  );
}
