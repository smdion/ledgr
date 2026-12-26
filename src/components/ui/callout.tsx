import type { ReactNode } from "react";
import { CheckCircle2, CircleAlert, Info, TriangleAlert } from "lucide-react";

/**
 * Each tone's tint (-50), border (-200) and title shade (-800). Each shade is
 * in the dark remap, so a Callout needs no `dark:` class.
 */
const TONES = {
  info: {
    Icon: Info,
    box: "bg-blue-50 border-blue-200",
    accent: "text-blue-800",
  },
  warn: {
    Icon: TriangleAlert,
    box: "bg-amber-50 border-amber-200",
    accent: "text-amber-800",
  },
  error: {
    Icon: CircleAlert,
    box: "bg-red-50 border-red-200",
    accent: "text-red-800",
  },
  success: {
    Icon: CheckCircle2,
    box: "bg-green-50 border-green-200",
    accent: "text-green-800",
  },
} as const;

/**
 * A note box: a status tint, its icon, an optional bold title in the tone's
 * shade, and the body in text-secondary.
 */
export function Callout({
  tone,
  title,
  className = "",
  role,
  children,
}: {
  tone: keyof typeof TONES;
  title?: ReactNode;
  className?: string;
  role?: "note";
  children: ReactNode;
}) {
  const { Icon, box, accent } = TONES[tone];
  return (
    <div
      role={role}
      className={`text-secondary flex gap-2 rounded-lg border px-3 py-2.5 text-xs ${box} ${className}`}
    >
      <Icon
        aria-hidden="true"
        className={`mt-px h-3.5 w-3.5 shrink-0 ${accent}`}
      />
      <div className="min-w-0 flex-1">
        {title != null && (
          <span className={`font-semibold ${accent}`}>{title} </span>
        )}
        {children}
      </div>
    </div>
  );
}
