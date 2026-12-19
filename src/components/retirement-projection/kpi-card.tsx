import { HelpTip } from "@/components/ui/help-tip";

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
    <div
      data-reading={reading}
      className={`border-subtle bg-surface-primary/40 flex flex-col rounded-lg border px-3 py-2.5 ${className}`}
    >
      <div className="text-caption text-faint flex items-center gap-1 font-semibold tracking-wider uppercase">
        {label}
        {tooltip && <HelpTip maxWidth={420} lines={tooltip} />}
      </div>
      <div className="mt-2 flex flex-1 flex-col">{children}</div>
    </div>
  );
}

/** The hero's five cards while its run loads. */
export function KpiSkeleton() {
  return (
    <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      {[0, 1, 2, 3, 4].map((i) => (
        <div
          key={i}
          className="border-subtle bg-surface-primary/40 min-h-[128px] animate-pulse rounded-lg border p-3"
        >
          <div className="bg-surface-strong/20 h-2.5 w-20 rounded" />
          <div className="bg-surface-strong/20 mt-4 h-8 w-24 rounded" />
          <div className="bg-surface-strong/20 mt-2 h-2 w-16 rounded" />
        </div>
      ))}
    </div>
  );
}
