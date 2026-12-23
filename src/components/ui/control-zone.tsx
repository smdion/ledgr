/** Tinted zone container that groups controls: "compute" (blue) changes what
 *  gets calculated, "display" (amber) only changes how results are shown.
 *  The `why` line explains the zone in plain language. */
export function ControlZone({
  tone,
  title,
  why,
  name,
  aside,
  children,
}: {
  /** "compute" (blue) = what gets calculated; "display" (amber) = lenses on
   *  computed results; "results" (violet) = the Simulation bar; "profile"
   *  (slate) = the saved settings a run starts from. */
  tone: "compute" | "display" | "results" | "profile";
  title: string;
  why: string;
  /** What the zone shows, after its why (the profile's name or picker). */
  name?: React.ReactNode;
  /** A control at the heading's right end. */
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`space-y-2 rounded-lg border px-3 py-2.5 ${ZONE_TONES[tone].zone}`}
    >
      <div className="flex flex-wrap items-baseline gap-1.5">
        <span
          className={`text-caption font-bold tracking-wide uppercase ${ZONE_TONES[tone].title}`}
        >
          {title}
        </span>
        <span className="text-caption text-faint">— {why}</span>
        {name && (
          <>
            <span className="text-caption text-faint">·</span>
            {name}
          </>
        )}
        {aside && <span className="ml-auto self-center">{aside}</span>}
      </div>
      {children}
    </div>
  );
}

/** Each zone's tint and title colour. */
const ZONE_TONES = {
  compute: {
    zone: "bg-blue-50/50 border-blue-200/80 dark:bg-blue-950/20 dark:border-blue-900/50",
    title: "text-blue-700 dark:text-blue-300",
  },
  display: {
    zone: "bg-amber-50/50 border-amber-200/80 dark:bg-amber-950/20 dark:border-amber-900/50",
    title: "text-amber-700 dark:text-amber-300",
  },
  results: {
    zone: "bg-violet-50/50 border-violet-200/80 dark:bg-violet-950/20 dark:border-violet-900/50",
    title: "text-violet-700 dark:text-violet-300",
  },
  profile: {
    zone: "bg-slate-50/60 border-slate-200/80 dark:bg-slate-900/20 dark:border-slate-700/50",
    title: "text-slate-700 dark:text-slate-300",
  },
} as const;

/** Quieter secondary-controls row inside a `ControlZone` — sits below the
 *  primary control(s), separated by a dashed rule so it reads as "more
 *  detail available" rather than competing for the same attention. */
export function ZoneSecondaryRow({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-dashed border-current/15 pt-2">
      {children}
    </div>
  );
}
