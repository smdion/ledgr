/**
 * The plan's salary raise: one rate, or each person's when they differ (salaries grow at each
 * person's own rate), and its label. A null rate is none typed: that pay follows inflation.
 */
import { RAISE_WORDS } from "@/lib/config/display-labels/spending-raise";
import { formatPercent } from "@/lib/utils/format";

type RaisePeople = ReadonlyArray<{
  name?: string | null;
  salaryAnnualIncrease?: number | string | null;
}>;

/** The shown people's shared rate, or `perPerson` (with `rate` null) when their rates differ. */
export type SalaryRaises = {
  rate: number | null;
  perPerson?: { name: string; rate: number | null }[];
};

export function salaryRaises(
  householdRate: number | null,
  people?: RaisePeople,
): SalaryRaises {
  const rates = (people ?? []).map((p) => ({
    name: p.name ?? "Person",
    rate:
      p.salaryAnnualIncrease == null ? null : Number(p.salaryAnnualIncrease),
  }));
  const [first] = rates;
  if (!first) return { rate: householdRate };
  // One rate when the people shown share it: their own, not the household person's.
  if (new Set(rates.map((r) => r.rate)).size < 2) return { rate: first.rate };
  return { rate: null, perPerson: rates };
}

/** The people a view shows: the one a person filter picks, else everyone. */
export function peopleShown<P extends { personId: number }>(
  people: readonly P[] | null | undefined,
  personFilter: number | "all",
): readonly P[] | undefined {
  if (!people) return undefined;
  if (personFilter === "all") return people;
  return people.filter((p) => p.personId === personFilter);
}

const rateLabel = (rate: number | null, blank: string) =>
  rate == null ? blank : formatPercent(rate, 1);

/** The salary raise as one label: "3.0%", or "Alex 3.0%, Sam follows inflation". */
export const salaryRaisesLabel = ({ rate, perPerson }: SalaryRaises) =>
  perPerson
    ? perPerson
        .map(
          (r) => `${r.name} ${rateLabel(r.rate, RAISE_WORDS.followsInflation)}`,
        )
        .join(", ")
    : rateLabel(rate, RAISE_WORDS.followInflation);

export const annualRaiseLabel = (
  householdRate: number | null,
  people?: RaisePeople,
) => salaryRaisesLabel(salaryRaises(householdRate, people));
