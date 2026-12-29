/** The engine input's `jobs`, a job or a list of them by person id. A year alone runs from its first
 *  day or through its last; no start is a job held since before the plan, no end one that runs on. */
import type { PlanJob } from "@/lib/pure/household/job-pay";

type Dated = {
  pay: number;
  otherWages?: number;
  start?: number | string;
  end?: number | string;
};

export const planJobs = (
  byPerson: Readonly<Record<number, Dated | Dated[]>>,
): PlanJob[] =>
  Object.entries(byPerson).flatMap(([id, jobs]) =>
    [jobs].flat().map(({ pay, otherWages = 0, start = 2015, end }) => ({
      personId: Number(id),
      pay,
      otherWages,
      startDate: typeof start === "number" ? `${start}-01-01` : start,
      endDate:
        end === undefined
          ? null
          : typeof end === "number"
            ? `${end}-12-31`
            : end,
    })),
  );
