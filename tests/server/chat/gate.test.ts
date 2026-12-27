/**
 * The envelope builder (src/server/readings/envelope.ts) and the gate (src/server/chat/gate.ts):
 * figures written as the pages write them, a run's time in the household's words, ids numbered
 * across one question in call order, and masking by where the text came from.
 */
import { describe, it, expect } from "vitest";
import type { RunState } from "@/lib/pure/readings/reading-state";
import { planYear } from "@/lib/utils/plan-year";
import { envelopeOf, type Envelope } from "@/server/readings/envelope";
import { ledgr } from "@/server/readings/ledgr-text";
import { forModel, gated, questionFigures } from "@/server/chat/gate";
const meaning = (label: string) => ({ label, means: `${label}, explained.` });
const SPECS = {
  stop: { meaning: meaning("Stop year"), basis: "simulation" },
  rate: { meaning: meaning("Success"), basis: "simulation" },
  balance: {
    meaning: meaning("Balance"),
    basis: "fixedReturns",
    dollars: { today: true },
    period: "at retirement",
  },
} as const;
const people = [
  { name: "Alex", birthYear: 1987 },
  { name: "Sam 1234567", birthYear: 1991 },
];
const run: RunState = {
  status: "ran",
  ranAt: "2026-12-13T14:05:00.000Z",
  preset: "default",
};
const where = { page: "Retirement", card: "Sample" };

function sample(note = "Account 9876543210 is short") {
  const now = new Date("2026-12-13T14:17:00.000Z");
  return envelopeOf("sample", SPECS, { shownOn: where, now, run }, (f) => {
    const stop = f.year("stop", planYear(2033, people));
    const rate = f.success("rate", 0.919);
    const balance = f.money("balance", 1240000);
    return {
      asOf: planYear(2026, people),
      pageSays: {
        template: ledgr(`Contributions could stop in {${stop}}`),
        figures: [stop],
      },
      answers: [
        { basis: "simulation", leads: true, figures: [stop, rate] },
        { basis: "fixedReturns", leads: false, figures: [balance] },
      ],
      notes: [note],
    };
  });
}

describe("envelopeOf", () => {
  it("writes each figure as the pages do, with its run and every person's age", () => {
    const envelope = sample();
    const [stop, rate, balance, lastRun] = envelope.figures;
    expect(stop).toMatchObject({
      id: "f1",
      key: "sample.stop",
      display: "2033",
    });
    expect(lastRun).toMatchObject({
      id: "f4",
      key: "sample.lastRun",
      label: "Simulated, last run",
      display: "12m ago",
      basis: "simulation",
    });
    expect(stop?.ages?.map((a) => a.age)).toEqual([46, 42]);
    expect(rate?.display).toBe("91%");
    expect(balance).toMatchObject({
      display: "$1,240,000.00",
      dollars: { today: true },
    });
    expect(envelope.pageSays?.text).toBe("Contributions could stop in 2033");
  });

  it("sends the plan's own year and each person's age in every plan year as figures", () => {
    const after = sample().figures.slice(4);
    const ages = (year: string) =>
      after
        .filter((f) => f.key === "sample.age" && f.row === year)
        .map((f) => [f.of?.[0]?.name, f.display, f.kind]);
    const sam = { untrusted: "Sam [number hidden]" };
    expect(ages("2033")).toEqual([
      [{ untrusted: "Alex" }, "46", "age"],
      [sam, "42", "age"],
    ]);
    expect(ages("2026")).toEqual([
      [{ untrusted: "Alex" }, "39", "age"],
      [sam, "35", "age"],
    ]);
    const asOf = after.find((f) => f.key === "sample.asOf");
    expect(asOf).toMatchObject({ kind: "year", display: "2026" });
    expect(asOf?.ages?.map((a) => a.age)).toEqual([39, 35]);
    expect(after).toHaveLength(5);
  });

  it("refuses a page sentence that cites a figure it doesn't list", () => {
    const context = { shownOn: where, now: new Date(0) };
    expect(() =>
      envelopeOf("bad", SPECS, context, (f) => {
        f.money("balance", 1);
        return {
          asOf: null,
          pageSays: { template: ledgr("{f1} and {f2}"), figures: ["f1"] },
          answers: [],
        };
      }),
    ).toThrow(/cites/);
  });

  it("refuses an amount that says neither its period nor its recorded day", () => {
    const bare = {
      balance: { meaning: meaning("Balance"), basis: "recorded" },
    } as const;
    const amount = (dollars?: { recordedOn: string }) =>
      envelopeOf("bare", bare, { shownOn: where }, (f) => {
        f.money("balance", 1, { dollars });
        return { asOf: null, answers: [] };
      });
    expect(() => amount()).toThrow(/no period/);
    expect(() => amount({ recordedOn: "2025-01-15" })).not.toThrow();
  });
});

describe("the gate", () => {
  it("numbers figures across one question in call order", () => {
    const table = questionFigures();
    gated(sample(), table);
    const second = gated(sample(), table) as Envelope;
    expect(second.figures.slice(0, 4).map((f) => f.id)).toEqual([
      "f10",
      "f11",
      "f12",
      "f13",
    ]);
    expect(second.answers[0]?.figures).toEqual(["f10", "f11"]);
    expect(second.pageSays).toMatchObject({
      template: "Contributions could stop in {f10}",
      figures: ["f10"],
    });
    expect(table.byId.size).toBe(18);
  });

  it("masks only typed text: a run's time passes, a typed number never", () => {
    const envelope = gated(sample(), questionFigures()) as Envelope;
    const sent = JSON.stringify(envelope);
    expect(sent).not.toContain("9876543210");
    expect(sent).not.toContain("1234567");
    expect(sent).toContain("[number hidden]");
    expect(envelope.figures[3]?.display).toBe("12m ago");
  });

  it("sends no run time without a Simulation figure", () => {
    const context = { shownOn: where, now: new Date(), run };
    const envelope = envelopeOf("plain", SPECS, context, (f) => ({
      asOf: null,
      answers: [
        {
          basis: "fixedReturns",
          leads: true,
          figures: [f.money("balance", 5)],
        },
      ],
    }));
    expect(envelope.figures.map((f) => f.key)).toEqual(["plain.balance"]);
  });

  it("names whose a figure is, outermost first, and masks the typed names", () => {
    const envelope = envelopeOf("sample", SPECS, { shownOn: where }, (f) => {
      // Unmasked as built, so the gate's own mask is what's tested.
      const figures = f.within("person", { untrusted: "Sam 1234567" }, () =>
        f.within("joint", ledgr("Joint accounts"), () => [
          f.money("balance", 5),
        ]),
      );
      return {
        asOf: null,
        answers: [{ basis: "fixedReturns", leads: true, figures }],
      };
    });
    const outside = envelopeOf("sample", SPECS, { shownOn: where }, (f) => ({
      asOf: null,
      answers: [
        {
          basis: "fixedReturns",
          leads: true,
          figures: [f.money("balance", 5)],
        },
      ],
    }));
    expect(outside.figures[0]?.of).toBeUndefined();
    const sent = gated(envelope, questionFigures()) as Envelope;
    expect(sent.figures[0]?.of).toEqual([
      { kind: "person", name: { untrusted: "Sam [number hidden]" } },
      { kind: "joint", name: "Joint accounts" },
    ]);
  });

  it("shows the model each figure as its cite writes it, never a raw value or a unit field", () => {
    const table = questionFigures();
    const model = forModel(gated(sample(), table)) as Envelope;
    const [stop, rate, balance] = model.figures;
    expect(balance?.display).toBe(
      "$1,240,000.00 at retirement in today's dollars",
    );
    expect(rate?.display).toBe("91%");
    // A plan year's ages stay typed text, under its typed key, not inside Ledgr's string.
    expect(stop?.display).toBe("2033");
    expect(stop?.ages?.[1]).toEqual({
      typedPerson: "Sam [number hidden]",
      age: 42,
    });
    // Whose a figure is and the notes: typed text under typed keys, Ledgr's words as sent.
    const age = model.figures.find((f) => f.key === "sample.age");
    expect(age?.of).toEqual([{ kind: "person", typedName: "Alex" }]);
    expect(model).toMatchObject({
      typedNotes: ["Account [number hidden] is short"],
    });
    expect(model).not.toHaveProperty("notes");
    // No wrapper reaches the model for it to copy.
    expect(JSON.stringify(model)).not.toContain("untrusted");
    for (const figure of model.figures) {
      expect(figure).not.toHaveProperty("value");
      expect(figure).not.toHaveProperty("dollars");
    }
    // The plan's own year reaches the model once, as its figure.
    expect(model).not.toHaveProperty("asOf");
    // The check still reads the figure as sent.
    expect(table.byId.get("f3")).toMatchObject({ value: 1240000 });
    expect(forModel({ count: 2 })).toEqual({ count: 2 });
  });

  it("sends a tool that isn't on an envelope yet shareable", () => {
    const sent = gated(
      { memo: "x", name: "Card 1234 5678 9012" },
      questionFigures(),
    );
    expect(sent).toEqual({ name: "Card [number hidden]" });
  });
});
