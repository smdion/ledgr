import { FormInput } from "@/components/forms/form-input";
import { percentDraft } from "./asset-class-drafts";

/** One percent box of the asset class editor: what was typed, else the figure in effect. */
export function DraftPercentInput({
  label,
  draft,
  rate,
  onType,
}: {
  label: string;
  /** Undefined until something is typed. */
  draft: string | undefined;
  rate: number;
  onType: (text: string) => void;
}) {
  return (
    <FormInput
      aria-label={label}
      type="number"
      step="0.1"
      value={draft ?? percentDraft(rate)}
      onChange={(e) => onType(e.target.value)}
      className="text-center"
    />
  );
}
