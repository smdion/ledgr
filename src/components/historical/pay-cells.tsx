/** Each person's recorded pay on the Historical page: the salary and bonus cells of a year. */
import { Card } from "@/components/ui/card";
import { isAdmin, useUser } from "@/lib/context/user-context";
import { ColHeader, EditableCell } from "./cells";

type PayDetails = Record<string, { base: number; bonus: number }>;
export type PayEditing = {
  personIdByName: Record<string, number>;
  onSavePay: (
    personId: number,
    year: number,
    pay: { salary?: number; bonus?: number },
  ) => void;
  isSaving: boolean;
  notes: Record<string, string>;
  onUpsertNote: (year: number, field: string, note: string) => void;
};

const PAY_FIELDS = [
  { field: "salary", of: "base" },
  { field: "bonus", of: "bonus" },
] as const;

/** A year's salary cells, then its bonus cells, one per name. The live year is read-only. */
export function PayCells({
  names,
  year,
  isCurrent = false,
  details,
  personIdByName,
  onSavePay,
  ...editing
}: PayEditing & {
  names: string[];
  year: number;
  isCurrent?: boolean;
  details: PayDetails;
}) {
  return PAY_FIELDS.map(({ field, of }) =>
    names.map((name, index) => (
      <EditableCell
        key={`${field}-${name}`}
        value={details[name]?.[of] ?? null}
        field={field}
        year={year}
        isCurrent={isCurrent}
        onSave={(_, pay) => {
          const personId = personIdByName[name];
          if (personId !== undefined) onSavePay(personId, year, pay);
        }}
        border={index === 0}
        {...editing}
      />
    )),
  );
}

/** Where an admin enters the pay of a past year that isn't finalized: it has no table row yet. */
export function OpenYearPay({
  years,
  ...editing
}: PayEditing & { years: { year: number; salaryDetails: PayDetails }[] }) {
  const admin = isAdmin(useUser());
  const names = Object.keys(editing.personIdByName);
  if (!admin || years.length === 0 || names.length === 0) return null;
  return (
    <Card title="Pay for years not finalized yet" className="mb-6">
      <p className="text-muted mb-2 text-sm">
        Finalizing a year records everyone&apos;s pay for it. Double-click a
        cell to enter it: the salary first, then any bonus. Without one, the
        bonus counts as $0. Enter a $0 salary for someone who had no pay.
      </p>
      <div className="overflow-x-auto">
        <table className="text-xs">
          <thead>
            <tr className="border-b">
              <ColHeader>Year</ColHeader>
              {PAY_FIELDS.map(({ field }) =>
                names.map((name, index) => (
                  <ColHeader key={`${field}-${name}`} border={index === 0}>
                    {`${name}, ${field}`}
                  </ColHeader>
                )),
              )}
            </tr>
          </thead>
          <tbody>
            {years.map(({ year, salaryDetails }) => (
              <tr key={year} className="border-b">
                <td className="px-1.5 py-1.5 text-right font-medium">{year}</td>
                <PayCells
                  names={names}
                  year={year}
                  details={salaryDetails}
                  {...editing}
                />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
