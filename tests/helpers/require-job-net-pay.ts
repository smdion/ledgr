import type { computeJobNetPayPerCheck } from "@/server/services/paycheck/job-net-pay";

/** The job's net pay per check; fails the test with the refusal when there is none. */
export function requireJobNetPay(
  pay: Awaited<ReturnType<typeof computeJobNetPayPerCheck>>,
) {
  if ("refusal" in pay) throw new Error(pay.refusal);
  return pay;
}
