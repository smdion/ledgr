/** Each person's recorded pay on the Historical page: the salary and bonus cells of a year. */
import { EditableCell } from "./cells";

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
