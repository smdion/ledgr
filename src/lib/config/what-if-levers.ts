/**
 * The closed set of plan what-ifs the chat can run: each lever's bounds. A what-if runs the
 * saved plan at fixed returns with one or more levers moved and saves nothing.
 */

/** The levers, by key. */
export const WHAT_IF_LEVERS = {
  /** Everyone with a job in the plan retires this many whole years later (negative: sooner). */
  retireYears: { min: -10, max: 10 },
  /** The Retirement budget this many dollars a month higher (negative: lower), today's dollars. */
  retirementSpending: { min: -50_000, max: 50_000 },
  /** This many dollars a month more saved until retirement, today's dollars. */
  extraSaving: { min: 0, max: 50_000 },
} as const;

/** Why a what-if can't run on a plan: its Projection isn't set up, no one has a job to retire
 *  from, an earner has retired, the move passes today or the plan's end, or spending drops below $0. */
export type WhatIfRefusal =
  | "notSetUp"
  | "noEarner"
  | "alreadyRetired"
  | "retiresInThePast"
  | "retiresAtPlanEnd"
  | "spendingBelowZero";
