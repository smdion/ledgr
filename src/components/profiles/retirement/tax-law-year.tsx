import { trpc } from "@/lib/trpc";
import { useInvalidateRetirement } from "./use-invalidate-retirement";

/** The tax law a profile's projections are priced under; no year follows the newest. */
export function taxLawYearLabel(taxParamsYear: number | null): string {
  return taxParamsYear === null ? "Latest (auto)" : String(taxParamsYear);
}

/** The bar's tax-law picker: part of the profile itself, like its name. */
export function TaxLawYear({
  profile,
  canEdit,
  onError,
}: {
  profile: { id: number; name: string; taxParamsYear: number | null };
  canEdit: boolean;
  onError: (message: string | null) => void;
}) {
  const invalidate = useInvalidateRetirement();
  // The years come from tax_brackets, the reference table with the broadest coverage.
  const { data: taxBracketRows } = trpc.settings.taxBrackets.list.useQuery();
  const years = Array.from(
    new Set((taxBracketRows ?? []).map((r) => r.taxYear)),
  ).sort((a, b) => b - a);
  const updateMutation = trpc.retirement.retirementProfiles.update.useMutation({
    onSuccess: () => {
      invalidate();
      onError(null);
    },
    onError: (e) => onError(e.message),
  });

  return (
    <div>
      <span className="text-faint">Tax law </span>
      {canEdit ? (
        <select
          aria-label={`Tax law year for ${profile.name}`}
          value={profile.taxParamsYear ?? ""}
          onChange={(e) =>
            updateMutation.mutate({
              id: profile.id,
              taxParamsYear: e.target.value ? Number(e.target.value) : null,
            })
          }
          className="text-secondary hover:border-border focus:border-accent cursor-pointer rounded border border-transparent bg-transparent px-0.5 text-xs font-semibold focus:outline-none"
        >
          <option value="">{taxLawYearLabel(null)}</option>
          {years.map((year) => (
            <option key={year} value={year}>
              {year}
            </option>
          ))}
        </select>
      ) : (
        <span className="text-secondary font-semibold">
          {taxLawYearLabel(profile.taxParamsYear)}
        </span>
      )}
    </div>
  );
}
