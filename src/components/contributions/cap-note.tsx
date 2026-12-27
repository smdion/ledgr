import { maskAmountsInText } from "@/lib/utils/format";

/** Under a plan within 1% of pay of its limit: "Nearly" while some is left. */
export function MaxedOutNote({
  blended,
  left,
}: {
  blended: boolean;
  left: number;
}) {
  const plan = blended ? "on track to max" : "set to max";
  return (
    <p className="text-caption mt-0.5 text-green-600">
      {left > 0 ? `Nearly ${plan}` : plan[0]!.toUpperCase() + plan.slice(1)}
    </p>
  );
}

/** What to fix on a contribution (capMessage), its amounts masked in privacy mode. */
export function CapNote({
  message,
  className,
}: {
  message: string | null;
  className: string;
}) {
  if (!message) return null;
  return (
    <p className={`text-caption ${className}`}>{maskAmountsInText(message)}</p>
  );
}
