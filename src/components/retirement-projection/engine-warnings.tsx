import { keyedLines } from "@/components/ui/warning-lines";
import { Callout } from "@/components/ui/callout";
import { maskAmountsInText } from "@/lib/utils/format";

/** A run's engine warnings in one warn Callout, a line each (nothing when
 *  there are none). */
export function EngineWarnings({
  warnings,
  className,
}: {
  warnings: readonly string[];
  /** The space around it, where what's above has none of its own. */
  className?: string;
}) {
  if (warnings.length === 0) return null;
  return (
    <Callout tone="warn" className={className}>
      {keyedLines(warnings).map(({ key, text }) => (
        <div key={key}>{maskAmountsInText(text)}</div>
      ))}
    </Callout>
  );
}
