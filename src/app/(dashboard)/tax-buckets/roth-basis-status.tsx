import type { RothBasisMeta } from "@/lib/pure/accounts/account-balances.types";

export function isoDateOnly(d: string | Date | null): string {
  if (!d) return "";
  const s = typeof d === "string" ? d : d.toISOString();
  return s.slice(0, 10);
}

/** A stored Roth basis row's status under its form: reviewed or carried forward. */
export function RothBasisStatus({ meta }: { meta: RothBasisMeta }) {
  return (
    <span className="text-faint">
      {meta.isSeeded
        ? `carried forward from ${meta.year - 1}, not yet reviewed for ${meta.year}`
        : `updated ${isoDateOnly(meta.updatedAt)} for ${meta.year}`}
    </span>
  );
}
