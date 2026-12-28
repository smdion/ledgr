/**
 * Collapsed-<summary> status badges for the Integrations preview panel's four linking sections:
 * one labeled "N label" count per status, in Badge's text shades.
 */
import { Badge } from "@/components/ui/badge";

const TONE_COLORS = {
  green: "green",
  amber: "amber",
  purple: "purple",
  faint: "gray",
  red: "red",
} as const;

export function SectionSummaryBadge({
  value,
  label,
  tone,
}: {
  value: number;
  label: string;
  tone: keyof typeof TONE_COLORS;
}) {
  return (
    <Badge
      subtle
      size="sm"
      case="normal"
      color={TONE_COLORS[tone]}
      className="whitespace-nowrap"
    >
      {value} {label}
    </Badge>
  );
}

export function SectionSummaryRow({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-caption flex items-center gap-2">{children}</span>
  );
}
