import { maskAmountsInText } from "@/lib/utils/format";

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
