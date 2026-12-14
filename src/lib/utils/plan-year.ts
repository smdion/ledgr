/** A plan-wide year with every person's age that year, written as every surface writes it. Its
 *  own module, apart from date.ts, so only the pages that write plan years bundle it. */
import { ageInYear } from "./date";

/** A person as a plan year's ages read them. */
export type PlanPerson = { name: string; birthYear: number };
/** A plan-wide year, every person's age that year by name, and `label`, as every surface
 *  writes it: "2033 (Alex 46, Sam 42)", or "2033" with no one. */
export type PlanYear = {
  year: number;
  ages: { person: string; age: number }[];
  label: string;
};

/** A plan-wide year with every person's age by `ageInYear`: the readings, the pages, the
 *  report and the chat all read it. */
export function planYear(
  year: number,
  people: readonly PlanPerson[],
): PlanYear {
  const ages = people.map((p) => ({
    person: p.name,
    age: ageInYear(p.birthYear, year),
  }));
  return planYearOf(year, ages);
}

/** A plan year from ages already worked out (an envelope's), labelled as `planYear` labels it. */
export function planYearOf(year: number, ages: PlanYear["ages"]): PlanYear {
  const named = ages.map((a) => `${a.person} ${a.age}`).join(", ");
  return { year, ages, label: named ? `${year} (${named})` : String(year) };
}
