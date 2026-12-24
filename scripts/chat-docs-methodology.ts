/**
 * The Methodology pages' text, and Help's chat security and figure checks
 * sections, as explain_ledgr reads them from their own elements,
 * split at headings.
 * Tables and worked examples are left out: their figures aren't a household's.
 */
import { isValidElement, type ReactNode } from "react";
import { ChatSecurityContent } from "@/components/help/chat-security";
import { FigureChecksContent } from "@/components/help/figure-checks";
import type { FigureChecks } from "./figure-checks";
import { AccumulationMethodologyContent } from "@/components/methodology/accumulation-content";
import { DecumulationMethodologyContent } from "@/components/methodology/decumulation-content";
import { MethodologyContent } from "@/components/methodology/methodology-content";
import { ProseSection } from "@/components/ui/prose-section";

/** Each page's title, as its PageHeader shows it, and its content. */
const PAGES: readonly [string, () => ReactNode][] = [
  ["Accumulation Methodology", AccumulationMethodologyContent],
  ["Decumulation Methodology", DecumulationMethodologyContent],
  ["Simulation Methodology", MethodologyContent],
];

/** Elements whose end ends a line of text. */
const BLOCKS = new Set(["p", "li", "div", "h4", "ol", "ul", "br"]);

/** The setting names the pages write as code, in words, so their sentences
 *  stay in the extract. gen-chat-docs.test.ts fails a name missing here. */
const CODE_WORDS: Readonly<Record<string, string>> = {
  brokerageRamp: "brokerage ramp",
  catchupAge: "catch-up age",
  contributionRate: "contribution rate",
  grossUpForTaxes: "gross up for taxes",
  limitGrowthRate: "limit growth rate",
  salaryCap: "salary cap",
  salaryGrowthRate: "salary growth rate",
  taxSplits: "tax splits",
};
const CODE_NAME = new RegExp(
  `\\b(?:${Object.keys(CODE_WORDS).join("|")})\\b`,
  "g",
);

export type MethodologyExcerpt = {
  page: string;
  section: string;
  heading: string | null;
  text: string[];
};

type Props = { children?: ReactNode; title?: string };

function propsOf(node: { props: unknown }): Props {
  return node.props as Props;
}

/** A function component: the pages' parts take no hooks, so calling one renders it. */
function isPart(type: unknown): type is (props: unknown) => ReactNode {
  return typeof type === "function";
}

/** A node's text, flat. */
function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return `${node}`;
  if (Array.isArray(node)) return node.map(textOf).join("");
  return isValidElement(node) ? textOf(propsOf(node).children) : "";
}

/** One page's excerpts: the text before its first section, then each
 *  section's text, split at its subsection headings. */
function excerptsOf(page: string, content: ReactNode): MethodologyExcerpt[] {
  const out: MethodologyExcerpt[] = [];
  let current: MethodologyExcerpt = {
    page,
    section: page,
    heading: null,
    text: [],
  };
  let line = "";
  const endLine = () => {
    const text = line
      .replace(CODE_NAME, (name) => CODE_WORDS[name] ?? name)
      .replace(/\s+/g, " ")
      .trim();
    if (text) current.text.push(text);
    line = "";
  };
  const start = (section: string, heading: string | null) => {
    endLine();
    current = { page, section, heading, text: [] };
    out.push(current);
  };
  const walk = (node: ReactNode): void => {
    if (typeof node === "string" || typeof node === "number") line += node;
    else if (Array.isArray(node)) node.forEach(walk);
    else if (!isValidElement(node) || node.type === "table") return;
    else if (node.type === "h4") start(current.section, textOf(node).trim());
    // A part with no children (a page's text kept in its own file) is read through what it renders.
    else if (isPart(node.type) && propsOf(node).children === undefined)
      walk(node.type(node.props));
    else {
      if (node.type === ProseSection) start(propsOf(node).title ?? page, null);
      if (node.type === "li") line += "- ";
      // JSX drops a line break before an element: keep the words apart.
      if (node.type === "code" && /\w$/.test(line)) line += " ";
      walk(propsOf(node).children);
      if (typeof node.type === "string" && BLOCKS.has(node.type)) endLine();
    }
  };
  out.push(current);
  walk(content);
  endLine();
  return out
    .map((e) => ({
      ...e,
      text: e.text.filter((t) => !/^-? ?Example\b/.test(t)),
    }))
    .filter((e) => e.text.length > 0 && !/^Example/.test(e.heading ?? ""));
}

/** Help's "Is the chat secure?" section, split at its headings. */
export function securityExcerpts(): MethodologyExcerpt[] {
  return excerptsOf("Help", ChatSecurityContent());
}

/** Help's "How Ledgr checks its figures" section, with these counts. */
export function figureCheckExcerpts(
  counts: FigureChecks,
): MethodologyExcerpt[] {
  return excerptsOf("Help", FigureChecksContent({ counts }));
}

/** Every Methodology page's excerpts, in page order. */
export function methodologyExcerpts(): MethodologyExcerpt[] {
  return PAGES.flatMap(([page, content]) => excerptsOf(page, content()));
}
