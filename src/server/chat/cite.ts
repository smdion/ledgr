/** The chat's answer check, run as the answer streams: every number the model writes
 *  itself passes one of the check's rules, or the answer fails. Markdown is stripped
 *  here; cite-render.ts renders the cites. */
import { otherPeriod, saysPeriod } from "./cite-period";
import {
  newMentioned,
  render,
  splitParts,
  type CitableFigure,
  type CitableReading,
  type Cite,
  type CiteContext,
  type Part,
} from "./cite-render";
import {
  isListMarker,
  numberKind,
  numberTokens,
  sameNumber,
  SECOND_PERSON,
  sentenceAt,
  streamCut,
  stripMarkdown,
  type NumberKind,
  type NumberToken,
} from "./cite-scan";

export type CheckRule =
  | "unknownFigure"
  | "unsourcedNumber"
  | "citePlanYear"
  | "leadFirst"
  | "estimateFigures"
  | "amountPeriod"
  | "otherPeriod";

/** A failed check: `said` (the model's own words) and `lead` (the ids that lead the
 *  reading a weaker answer came from) are for the regenerate note only; `number` is an
 *  unsourced number's kind, for the log. */
export type CheckFailure = {
  rule: CheckRule;
  keys: string[];
  said: string;
  number?: NumberKind;
  lead?: string[];
};

type Prepared = {
  byId: Map<string, CitableFigure>;
  literals: { text: string; figure: CitableFigure }[];
  leads: Map<string, string[]>;
  trails: Map<string, string[]>;
  /** A weaker answer's figure: its own call's leading ids, the page sentence's first. */
  leadOf: Map<string, string[]>;
  household: NumberToken[];
  explain: NumberToken[];
  /** The years the figures' periods name. */
  dated: NumberToken[];
  /** The people the plan years' ages name. */
  people: string[];
  /** The page sentences' templates. */
  sentences: string[];
};

function addTo(map: Map<string, string[]>, id: string, reading: string) {
  map.set(id, [...(map.get(id) ?? []), reading]);
}

/** Each figure's readings: those it leads in, and those where only a weaker answer has it. */
function roles(readings: readonly CitableReading[]) {
  const leads = new Map<string, string[]>();
  const trails = new Map<string, string[]>();
  const leadOf = new Map<string, string[]>();
  for (const r of readings) {
    const leading = new Set(r.pageSays?.figures);
    for (const a of r.answers)
      if (a.leads) a.figures.forEach((id) => leading.add(id));
    for (const id of leading) addTo(leads, id, r.reading);
    if (!r.answers.some((a) => a.leads)) continue;
    for (const a of r.answers)
      for (const id of a.figures)
        if (!leading.has(id)) {
          addTo(trails, id, r.reading);
          leadOf.set(id, [...leading]);
        }
  }
  return { leads, trails, leadOf };
}

function prepare(context: CiteContext): Prepared {
  const literals = context.figures.flatMap((figure) =>
    [figure.display, figure.short]
      .filter((text): text is string => text !== undefined && /\d/.test(text))
      .map((text) => ({ text, figure })),
  );
  return {
    byId: new Map(context.figures.map((f) => [f.id, f])),
    literals,
    ...roles(context.readings),
    household: context.householdText.flatMap(numberTokens),
    explain: context.explainText.flatMap(numberTokens),
    // Bare years only: a period's quarter or month is not a count Ledgr sent.
    dated: context.figures
      .flatMap((f) => numberTokens(f.period ?? ""))
      .filter((token) => /^\d{4}$/.test(token.text)),
    sentences: context.readings.flatMap((r) => r.pageSays?.template ?? []),
    people: [
      ...new Set(
        context.figures.flatMap(
          (f) => f.planYear?.ages.map((a) => a.person) ?? [],
        ),
      ),
    ],
  };
}

/** Whether `token`'s sentence presents it as the household's; "wait" while it runs on. */
function presentsAsHousehold(scan: string, token: NumberToken, final: boolean) {
  const sentence = sentenceAt(scan, token.start, token.end);
  if (SECOND_PERSON.test(sentence.text)) return true;
  return sentence.ended || final ? false : "wait";
}

/** The figures whose page string `token` was copied from. */
function copiedFrom(
  scan: string,
  token: NumberToken,
  p: Prepared,
): CitableFigure[] {
  return p.literals
    .filter(({ text }) => {
      for (
        let at = scan.indexOf(text, Math.max(0, token.end - text.length));
        at !== -1 && at <= token.start;
        at = scan.indexOf(text, at + 1)
      )
        if (at + text.length >= token.end) return true;
      return false;
    })
    .map(({ figure }) => figure);
}

/** One own number: the figures it mentions when it passes, its failure, or "wait". */
function judgeNumber(
  scan: string,
  token: NumberToken,
  p: Prepared,
  final: boolean,
): { ids: string[] } | CheckFailure | "wait" {
  if (isListMarker(scan, token)) return { ids: [] };
  const copied = copiedFrom(scan, token, p);
  const plain = copied.filter((f) => !f.planYear);
  const typed = p.household.some((h) => sameNumber(h, token));
  if (plain.length > 0) {
    const period = typed || saysPeriod(scan, token, plain, final);
    if (period === "wait") return "wait";
    if (period) return { ids: plain.map((f) => f.id) };
    const keys = plain.map((f) => f.key);
    return { rule: "amountPeriod", keys, said: token.text };
  }
  if (typed) return { ids: [] };
  if (p.explain.some((e) => sameNumber(e, token))) {
    const household = presentsAsHousehold(scan, token, final);
    if (household === "wait") return "wait";
    if (!household) return { ids: [] };
  }
  const said = token.text;
  if (copied.length > 0)
    return { rule: "citePlanYear", keys: copied.map((f) => f.key), said };
  const number = numberKind(scan, token, p.people);
  // The year of an amount's period ("in 2025") is Ledgr's own.
  if (number === "year" && p.dated.some((d) => sameNumber(d, token)))
    return { ids: [] };
  return { rule: "unsourcedNumber", keys: [], said, number };
}

/** The lead check: a figure only a weaker answer has comes after its reading's lead. */
function mention(
  ids: string[],
  p: Prepared,
  led: Set<string>,
  said: string,
): CheckFailure | null {
  for (const id of ids) for (const r of p.leads.get(id) ?? []) led.add(r);
  for (const id of ids)
    for (const r of p.trails.get(id) ?? [])
      if (!led.has(r)) {
        const key = p.byId.get(id)?.key;
        const lead = p.leadOf.get(id) ?? [];
        return {
          rule: "leadFirst",
          keys: key ? [key] : [],
          said,
          ...(lead.length > 0 && { lead }),
        };
      }
  return null;
}

function judgeCites(
  cites: readonly Cite[],
  text: string,
  p: Prepared,
  led: Set<string>,
): CheckFailure | null {
  for (const c of cites) {
    const said = text.slice(c.start, c.end);
    const figure = p.byId.get(c.id);
    if (!c.valid || !figure) return { rule: "unknownFigure", keys: [], said };
    const other = otherPeriod(text.slice(c.end), figure);
    if (other) return { rule: "otherPeriod", keys: [figure.key], said: other };
    const failure = mention([c.id], p, led, said);
    if (failure) return failure;
  }
  return null;
}

/** `text` up to `cut` with each cite and estimate blanked, so only own words are scanned. */
function ownWords(text: string, parts: readonly Part[], cut: number): string {
  let scan = text.slice(0, cut);
  for (const part of parts)
    if (part.kind !== "text")
      scan =
        scan.slice(0, part.start) +
        "\u0001".repeat(part.end - part.start) +
        scan.slice(part.end);
  return scan;
}

/** Every part and own number up to `cut`, in order: the first failure,
 *  or how much passed (less than `cut` while a sentence still decides one). */
function judge(
  text: string,
  parts: readonly Part[],
  cut: number,
  p: Prepared,
  final: boolean,
): { cut: number; failure?: CheckFailure } {
  const scan = ownWords(text, parts, cut);
  const numbers = numberTokens(scan).map((token) => ({
    kind: "number" as const,
    start: token.start,
    token,
  }));
  const spans = parts.filter(
    (part): part is Exclude<Part, { kind: "text" }> => part.kind !== "text",
  );
  const events = [...spans, ...numbers];
  events.sort((a, b) => a.start - b.start);
  const led = new Set<string>();
  for (const event of events) {
    let failure: CheckFailure | null;
    if (event.kind === "number") {
      const verdict = judgeNumber(scan, event.token, p, final);
      if (verdict === "wait") return { cut: event.start };
      failure =
        "rule" in verdict
          ? verdict
          : mention(verdict.ids, p, led, event.token.text);
    } else if (event.kind === "cite")
      failure = judgeCites([event], text, p, led);
    else if (event.open || event.cites.length === 0)
      failure = {
        rule: "estimateFigures",
        keys: [],
        said: text.slice(event.start, event.end),
      };
    else failure = judgeCites(event.cites, text, p, led);
    if (failure) return { cut, failure };
  }
  return { cut };
}

export type StreamStep =
  { ok: true; emit: string } | { ok: false; failure: CheckFailure };
export type FinalStep =
  | { ok: true; emit: string; text: string }
  | { ok: false; failure: CheckFailure };

/** A check for one streamed answer. `push` each model delta and send what it emits;
 *  text waits until a cite closes and each number is judged. After a failure, every
 *  call returns it. `finish` judges the rest and returns the whole rendered answer. */
export function createAnswerCheck(context: CiteContext) {
  const p = prepare(context);
  let raw = "";
  let emitted = "";
  let failed: CheckFailure | null = null;
  const step = (final: boolean): StreamStep => {
    if (failed) return { ok: false, failure: failed };
    const stripped = stripMarkdown(raw, final);
    const text = final ? stripped : stripped.slice(0, streamCut(stripped));
    const { parts, cut } = splitParts(text, final);
    const judged = judge(text, parts, cut, p, final);
    if (judged.failure) {
      failed = judged.failure;
      return { ok: false, failure: failed };
    }
    const rendered = render(
      text,
      parts,
      judged.cut,
      p.byId,
      newMentioned(p.sentences),
      final,
    );
    const emit = rendered.slice(emitted.length);
    emitted = rendered;
    return { ok: true, emit };
  };
  return {
    push(delta: string): StreamStep {
      raw += delta;
      return step(false);
    },
    finish(): FinalStep {
      const last = step(true);
      return last.ok ? { ...last, text: emitted } : last;
    },
  };
}

/** The whole answer at once: its rendered text, or the first failure. */
export function checkAnswer(answer: string, context: CiteContext): FinalStep {
  const check = createAnswerCheck(context);
  const pushed = check.push(answer);
  return pushed.ok ? check.finish() : pushed;
}

/** What of a failure the log gets: never the text or a value. */
export function failureForLog({ rule, keys, number }: CheckFailure) {
  return { rule, keys, ...(number && { number }) };
}

/** The note the regenerated round gets, naming what failed. */
export function regenerateNote(failure: CheckFailure): string {
  const said = `"${failure.said}"`;
  switch (failure.rule) {
    case "unknownFigure":
      return `${said} isn't a figure Ledgr sent for this question; cite only the ids it sent.`;
    case "unsourcedNumber":
      return `${said} isn't a figure Ledgr sent; cite figures by id.`;
    case "citePlanYear":
      return `${said} is a plan year; cite it by id so Ledgr adds every person's age.`;
    case "leadFirst": {
      const first = failure.lead?.[0];
      return first
        ? `${said} is from an answer the page doesn't lead with; cite {${first}} before it.`
        : `${said} is from an answer the page doesn't lead with; give the leading answer first.`;
    }
    case "estimateFigures":
      return `Write an estimate as [estimate: …] and cite inside it the Ledgr figures it starts from.`;
    case "amountPeriod":
      return `${said} is an amount; cite it by id so Ledgr writes what time it is for.`;
    case "otherPeriod":
      return `${said} isn't the time that amount is for; leave the time to its cite.`;
  }
}
