import { keyedLines } from "@/components/ui/warning-lines";
import { Callout } from "@/components/ui/callout";
import { maskAmountsInText } from "@/lib/utils/format";

/** A run's engine warnings in one warn Callout, a line each (nothing when
 *  there are none). */
export function EngineWarnings({ warnings }: { warnings: readonly string[] }) {
  if (warnings.length === 0) return null;
  return (
    <Callout tone="warn">
      {keyedLines(warnings).map(({ key, text }) => (
        <div key={key}>{maskAmountsInText(text)}</div>
      ))}
    </Callout>
  );
}
