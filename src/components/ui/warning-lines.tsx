import { maskAmountsInText } from "@/lib/utils/format";
import { Callout } from "./callout";

/** Lines with a React key that stays unique when two lines read the same. */
export function keyedLines(
  lines: readonly string[],
): { key: string; text: string }[] {
  const seen = new Map<string, number>();
  return lines.map((text) => {
    const occurrence = seen.get(text) ?? 0;
    seen.set(text, occurrence + 1);
    return { key: `${text}#${occurrence}`, text };
  });
}

/** A warn Callout with one line per warning; nothing with none. */
export function WarningBox({
  warnings = [],
  className = "",
}: {
  warnings?: readonly string[];
  className?: string;
}) {
  if (warnings.length === 0) return null;
  return (
    <Callout tone="warn" className={className}>
      {keyedLines(warnings).map(({ key, text }) => (
        <p key={key} className="text-sm">
          {maskAmountsInText(text)}
        </p>
      ))}
    </Callout>
  );
}
