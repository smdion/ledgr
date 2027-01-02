// The Dashboard's Basic view: its questions, the page each one's figures come from, and where a
// household adds what a question still needs.
import { profilesHref } from "@/lib/config/profile-tabs";

export type PageLink = { href: string; label: string };

export const BASIC_QUESTIONS = {
  takeHome: {
    question: "What is your take-home pay?",
    page: { href: "/paycheck", label: "Paycheck" },
  },
  budget: {
    question: "Does your pay cover your budget?",
    page: { href: "/budget", label: "Budget" },
  },
  surprise: {
    question: "Could you handle a surprise?",
    page: { href: "/savings", label: "Savings" },
  },
  saving: {
    question: "Are you saving enough?",
    page: { href: "/contributions", label: "Contributions" },
  },
  goals: {
    question: "Will your savings goals make it?",
    page: { href: "/savings", label: "Savings" },
  },
  moneyLasts: {
    question: "Will your money last?",
    page: { href: "/retirement", label: "Retirement" },
  },
  independence: {
    question: "How close is financial independence?",
    page: { href: "/milestones", label: "Milestones" },
  },
} satisfies Record<string, { question: string; page: PageLink }>;

export type BasicQuestionId = keyof typeof BASIC_QUESTIONS;

/** What a question with no answer yet needs, and where it's added. */
export const BASIC_NEEDS = {
  job: {
    needs: "Needs a job and its pay",
    fix: { href: "/historical", label: "Add a job" },
  },
  salaryProfile: {
    needs: "Needs an active Salary Profile",
    fix: { href: profilesHref("salary"), label: "Make one active" },
  },
  budget: {
    needs: "Needs a budget",
    fix: { href: "/budget", label: "Add a budget" },
  },
  payAndBudget: {
    needs: "Needs your pay and a budget",
    fix: { href: "/budget", label: "Add a budget" },
  },
  essentials: {
    needs: "Needs your essential expenses",
    fix: { href: "/budget", label: "Mark them on Budget" },
  },
  emergencyFund: {
    needs: "Needs an emergency fund goal",
    fix: { href: "/savings", label: "Add a goal" },
  },
  goal: {
    needs: "No savings goals yet",
    fix: { href: "/savings", label: "Add a goal" },
  },
} satisfies Record<string, { needs: string; fix: PageLink }>;
