/** The stored children (SK_CHILD_BIRTH_YEARS), checked: apart from child-birth-years.ts so Zod
 *  stays out of the Taxes page's bundle. */
import { z } from "zod/v4";
import { SK_CHILD_BIRTH_YEARS } from "@/lib/constants/settings-keys";
import { zYear } from "@/lib/utils/zod-fields";

export const childBirthYearsSchema = z.array(zYear);

/** The stored birth years; null when not entered, or not a list of years. */
export function childBirthYearsSetting(
  appSettings: readonly { key: string; value: unknown }[],
): number[] | null {
  const stored = appSettings.find((s) => s.key === SK_CHILD_BIRTH_YEARS)?.value;
  const years = childBirthYearsSchema.safeParse(stored);
  return years.success ? years.data : null;
}
