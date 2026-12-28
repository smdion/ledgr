/**
 * Centring the Simulation's returns on the household's return table: a typical run compounds at
 * the table's rate, and the draws keep their volatility and correlations.
 */
import { describe, expect, it } from "vitest";
import {
  buildCorrelationMatrix,
  blendedReturnStats,
  choleskyDecomposition,
  createPRNG,
  geometricMean,
  sampleBlendedReturn,
} from "@/lib/pure/simulation/random";
import {
  centredReturn,
  centredReturnScales,
  centredStats,
} from "@/lib/pure/simulation/return-centre";
import {
  calculateMonteCarlo,
  trialSetup,
} from "@/lib/pure/simulation/monte-carlo";
import { runTrials } from "@/lib/pure/simulation/trial-run";
import { yearReturnRanges } from "@/lib/pure/simulation/year-return-range";
import type { SystemGlidePathKey } from "@/lib/constants/glide-path";
import { publishedMix } from "@/lib/pure/simulation/published-mix";
import { readSimulationPresetsFile } from "@/lib/db/migrate/reference-data";
import {
  ASSET_CLASSES,
  CORRELATIONS,
  CURRENT_GLIDE_PATH,
  makeMCInput,
  makeTrinityInput,
  trinityHorizon,
} from "../../benchmarks/benchmark-helpers";

const AGES = Array.from({ length: 61 }, (_, i) => 35 + i);
const corr = buildCorrelationMatrix(ASSET_CLASSES, CORRELATIONS);

/** Four bands, as the household's table reads: a rate from each age. */
const FOUR_BANDS = [
  { label: "Age 35", rate: 0.07 },
  { label: "Age 50", rate: 0.065 },
  { label: "Age 60", rate: 0.06 },
  { label: "Age 70", rate: 0.055 },
];
const tableAt = (age: number) =>
  [...FOUR_BANDS].reverse().find((r) => Number(r.label.slice(4)) <= age)!.rate;

const scalesFor = (
  returnRates: { label: string; rate: number }[],
  ages: readonly number[] = AGES,
) =>
  centredReturnScales({
    ages,
    assetClasses: ASSET_CLASSES,
    correlationMatrix: corr,
    glidePath: CURRENT_GLIDE_PATH,
    returnRates,
    inflationRate: 0,
  });

describe("centredReturnScales and centredStats", () => {
  it("the centred mix's median compounding rate is the table's rate at every age", () => {
    const scales = scalesFor(FOUR_BANDS);
    AGES.forEach((age, i) => {
      const base = blendedReturnStats(
        ASSET_CLASSES,
        corr,
        CURRENT_GLIDE_PATH,
        age,
      )!;
      const centred = centredStats(base, scales[i]!, 0);
      const median = geometricMean(centred.expectedReturn, centred.volatility);
      expect(median).toBeCloseTo(tableAt(age), 12);
      // Relative volatility is unchanged: V / (1 + E).
      expect(centred.volatility / (1 + centred.expectedReturn)).toBeCloseTo(
        base.volatility / (1 + base.expectedReturn),
        12,
      );
    });
  });

  it("a table equal to the mix's own median rate gives a scale of 1", () => {
    const own = AGES.map((age) => {
      const s = blendedReturnStats(
        ASSET_CLASSES,
        corr,
        CURRENT_GLIDE_PATH,
        age,
      )!;
      return {
        label: `Age ${age}`,
        rate: geometricMean(s.expectedReturn, s.volatility),
      };
    });
    for (const k of scalesFor(own)) expect(k).toBeCloseTo(1, 12);
  });

  it("a flat rate gives a scale that moves with the mix", () => {
    const scales = scalesFor([{ label: "Age 35", rate: 0.07 }]);
    expect(new Set(scales.map((k) => k.toFixed(4))).size).toBeGreaterThan(1);
    expect(scales.every((k) => k > 0.97 && k < 1.03)).toBe(true);
  });

  it("past the table's last age the last rate holds", () => {
    const short = scalesFor([{ label: "Age 35", rate: 0.05 }], [90, 95]);
    const long = scalesFor(
      [
        { label: "Age 35", rate: 0.05 },
        { label: "Age 40", rate: 0.05 },
      ],
      [90, 95],
    );
    expect(short).toEqual(long);
  });

  it("an age below the table's first rate stays uncentred", () => {
    expect(scalesFor([{ label: "Age 50", rate: 0.05 }], [40])).toEqual([1]);
  });

  it("a low table stays finite and keeps the class gaps (k below 1, above 0)", () => {
    const [k] = scalesFor([{ label: "Age 35", rate: 0.02 }], [85]);
    expect(k).toBeGreaterThan(0.9);
    expect(k).toBeLessThan(1);
    // Same log shift on every class: the gaps in log terms stay.
    const gap = (mean: number) => Math.log(1 + mean);
    const stocks = ASSET_CLASSES[0]!.meanReturn;
    const cash = ASSET_CLASSES[4]!.meanReturn;
    const shifted = (m: number) => Math.log(k! * (1 + m));
    expect(shifted(stocks) - shifted(cash)).toBeCloseTo(
      gap(stocks) - gap(cash),
      12,
    );
  });

  it("a rate of -100% or below holds the scale at 0, never NaN", () => {
    for (const rate of [-1, -1.5])
      expect(scalesFor([{ label: "Age 35", rate }], [40, 80])).toEqual([0, 0]);
    expect(centredReturn(0.12, 0, 0.03)).toBe(-1);
  });

  it("a scale of exactly 1 and no inflation return the draw as it is", () => {
    expect(centredReturn(0.123456789, 1, 0)).toBe(0.123456789);
  });

  it("sim/RC1 [SIM-28] a year's inflation goes on top of the draw above inflation", () => {
    expect(centredReturn(0.05, 1, 0.03)).toBeCloseTo(1.05 * 1.03 - 1, 15);
    expect(centredReturn(-0.2, 1, 0.04)).toBeCloseTo(0.8 * 1.04 - 1, 15);
  });

  it("centred, the median rate is the table's at any plan inflation: the table includes it", () => {
    for (const inflationRate of [0, 0.025, 0.04]) {
      const [k] = centredReturnScales({
        ages: [50],
        assetClasses: ASSET_CLASSES,
        correlationMatrix: corr,
        glidePath: CURRENT_GLIDE_PATH,
        returnRates: [{ label: "Age 35", rate: 0.07 }],
        inflationRate,
      });
      const base = blendedReturnStats(
        ASSET_CLASSES,
        corr,
        CURRENT_GLIDE_PATH,
        50,
      )!;
      const c = centredStats(base, k!, inflationRate);
      expect(geometricMean(c.expectedReturn, c.volatility)).toBeCloseTo(
        0.07,
        12,
      );
    }
  });

  it("uncentred, the median rate is the mix's above inflation combined with the plan's", () => {
    const base = blendedReturnStats(
      ASSET_CLASSES,
      corr,
      CURRENT_GLIDE_PATH,
      50,
    )!;
    const c = centredStats(base, 1, 0.03);
    expect(geometricMean(c.expectedReturn, c.volatility)).toBeCloseTo(
      (1 + geometricMean(base.expectedReturn, base.volatility)) * 1.03 - 1,
      12,
    );
  });
});

describe("centred draws", () => {
  const choleskyL = choleskyDecomposition(corr);
  const age = 45;
  const rate = 0.065;
  const [scale] = scalesFor([{ label: "Age 35", rate }], [age]);

  it("the same seed gives draws shifted by exactly ln k in log terms", () => {
    const a = createPRNG(7);
    const b = createPRNG(7);
    for (let i = 0; i < 200; i++) {
      const raw = sampleBlendedReturn(
        a,
        ASSET_CLASSES,
        choleskyL,
        CURRENT_GLIDE_PATH,
        age,
      );
      const centred = centredReturn(
        sampleBlendedReturn(
          b,
          ASSET_CLASSES,
          choleskyL,
          CURRENT_GLIDE_PATH,
          age,
        ),
        scale!,
        0,
      );
      expect(Math.log(1 + centred) - Math.log(1 + raw)).toBeCloseTo(
        Math.log(scale!),
        12,
      );
    }
  });

  it("a glide-path age whose weights sum to 99.95% stays exact", () => {
    const off = [{ age: 35, allocations: { 1: 0.6, 2: 0.3, 3: 0.0995 } }];
    const [k] = centredReturnScales({
      ages: [40],
      assetClasses: ASSET_CLASSES,
      correlationMatrix: corr,
      glidePath: off,
      returnRates: [{ label: "Age 35", rate: 0.05 }],
      inflationRate: 0,
    });
    const base = blendedReturnStats(ASSET_CLASSES, corr, off, 40)!;
    const c = centredStats(base, k!, 0);
    expect(geometricMean(c.expectedReturn, c.volatility)).toBeCloseTo(0.05, 12);
  });

  it("the year return range moves with the scale and stays ordered", () => {
    const common = {
      ages: [age],
      assetClasses: ASSET_CLASSES,
      correlations: CORRELATIONS,
      glidePath: CURRENT_GLIDE_PATH,
      clampMin: -0.5,
      clampMax: 1,
      inflationRate: 0,
    };
    const plain = yearReturnRanges(common)[0]!;
    const centred = yearReturnRanges({
      ...common,
      returnRates: [{ label: "Age 35", rate }],
    })[0]!;
    expect(centred.low).toBeCloseTo(scale! * (1 + plain.low) - 1, 12);
    expect(centred.high).toBeCloseTo(scale! * (1 + plain.high) - 1, 12);
  });
});

// Over a million draws a test: 12 to 16 seconds on a slow CI machine, past the default limit.
describe("the three shipped glide paths, centred", { timeout: 60_000 }, () => {
  const shipped = readSimulationPresetsFile();
  const classes = shipped.asset_class_params.map((c) => ({
    id: c.sort_order,
    name: c.name,
    meanReturn: Number(c.mean_return),
    stdDev: Number(c.std_dev),
  }));
  const idOf = (name: string) => classes.find((c) => c.name === name)!.id;
  const shippedCorr = buildCorrelationMatrix(
    classes,
    shipped.asset_class_correlations.map((r) => ({
      classAId: idOf(r.class_a),
      classBId: idOf(r.class_b),
      correlation: Number(r.correlation),
    })),
  );
  const choleskyL = choleskyDecomposition(shippedCorr);
  const glidePathOf = (preset: SystemGlidePathKey) =>
    publishedMix(shipped.built_in_mixes, preset, 65).map((row) => ({
      age: row.age,
      allocations: Object.fromEntries(
        Object.entries(row.shares).map(([name, share]) => [idOf(name), share]),
      ),
    }));
  const scalesOn = (
    glidePath: ReturnType<typeof glidePathOf>,
    returnRates: { label: string; rate: number }[],
    ages: readonly number[],
  ) =>
    centredReturnScales({
      ages,
      assetClasses: classes,
      correlationMatrix: shippedCorr,
      glidePath,
      returnRates,
      inflationRate: 0,
    });
  /** One centred draw, unclamped. */
  const centredDraw = (
    rng: ReturnType<typeof createPRNG>,
    glidePath: ReturnType<typeof glidePathOf>,
    age: number,
    scale: number,
  ) =>
    centredReturn(
      sampleBlendedReturn(rng, classes, choleskyL, glidePath, age),
      scale,
      0,
    );
  const MIXES = [
    ["More stocks", "aggressive"],
    ["Balanced", "default"],
    ["Fewer stocks", "conservative"],
  ] as const;

  it("the file ships exactly these three glide paths", () => {
    expect(shipped.built_in_mixes.map((m): string => m.preset).sort()).toEqual(
      MIXES.map(([, key]) => key).sort(),
    );
  });

  for (const [name, preset] of MIXES) {
    const glidePath = glidePathOf(preset);

    it(`${name}: a typical year compounds at the table's rate at each age (within 0.05 points)`, () => {
      const ages = [35, 45, 55, 65, 75, 85, 95];
      const scales = scalesOn(glidePath, FOUR_BANDS, ages);
      const n = 200_000;
      ages.forEach((age, i) => {
        // The draws' exact mean is known, so their sample mean's miss corrects ln(1 + R)'s
        // (a control variate): the noise left is far under the tolerance.
        const exactMean = centredStats(
          blendedReturnStats(classes, shippedCorr, glidePath, age)!,
          scales[i]!,
          0,
        ).expectedReturn;
        const rng = createPRNG(11 + age);
        const draws = Array.from({ length: n }, () =>
          centredDraw(rng, glidePath, age, scales[i]!),
        );
        const logs = draws.map((r) => Math.log(1 + r));
        const meanDraw = draws.reduce((s, r) => s + r, 0) / n;
        const meanLog = logs.reduce((s, x) => s + x, 0) / n;
        let covariance = 0;
        let variance = 0;
        draws.forEach((r, t) => {
          covariance += (r - meanDraw) * (logs[t]! - meanLog);
          variance += (r - meanDraw) ** 2;
        });
        const corrected =
          meanLog - (covariance / variance) * (meanDraw - exactMean);
        const gap = Math.exp(corrected) - 1 - tableAt(age);
        expect(Math.abs(gap), `${name} age ${age}: gap ${gap}`).toBeLessThan(
          0.0005,
        );
      });
    });

    it(`${name}: the median run's annualised return over 10 and 20 years is the table's rate (within 0.1 points)`, () => {
      // A median carries more sampling noise than a mean, and the log-returns' skew puts it
      // up to about 0.04 points under the mean, so this bound is wider than the year's.
      const ages = Array.from({ length: 20 }, (_, i) => 45 + i);
      const scales = scalesOn(
        glidePath,
        [{ label: "Age 35", rate: 0.06 }],
        ages,
      );
      const rng = createPRNG(5);
      const paths = Array.from({ length: 40_000 }, () =>
        ages.map((a, i) =>
          Math.log(1 + centredDraw(rng, glidePath, a, scales[i]!)),
        ),
      );
      for (const years of [10, 20]) {
        const annual = paths
          .map((p) => p.slice(0, years).reduce((s, x) => s + x, 0) / years)
          .sort((x, y) => x - y);
        const gap = Math.exp(annual[annual.length / 2]!) - 1 - 0.06;
        expect(
          Math.abs(gap),
          `${name} ${years} years: gap ${gap}`,
        ).toBeLessThan(0.001);
      }
    });
  }
});

describe("the centre line on the Simulation's input", () => {
  const horizon = trinityHorizon(30);
  const engineInput = makeTrinityInput({
    currentAge: 35,
    ...horizon,
    returnRates: AGES.map((age) => ({
      label: `Age ${age}`,
      rate: tableAt(age),
    })),
  });
  const base = makeMCInput(engineInput, { numTrials: 30 });
  const centreRates = engineInput.returnRates;
  const draws = (rates: typeof centreRates | undefined) =>
    runTrials(trialSetup({ ...base, centreRates: rates }, []), undefined)
      .returnsByYear;

  it("absent is the uncentred run, and a line moves the draws", () => {
    expect(trialSetup(base, []).returnScales).toBeUndefined();
    expect(draws(undefined)).not.toEqual(draws(centreRates));
  });

  it("centres on the line it is given, not on the plan's own rates", () => {
    const given = trialSetup(
      { ...base, centreRates: [{ label: "Age 35", rate: 0.03 }] },
      [],
    );
    const own = trialSetup({ ...base, centreRates }, []);
    expect(own.returnScales![0]! / given.returnScales![0]!).toBeCloseTo(
      (1 + tableAt(35)) / 1.03,
      12,
    );
  });

  it("centred, every unclamped draw sits at ln k from the uncentred one", () => {
    const setup = trialSetup({ ...base, centreRates }, []);
    const plain = draws(undefined);
    const centred = draws(centreRates);
    expect(setup.returnScales).toHaveLength(plain.length);
    plain.forEach((year, yi) =>
      year.forEach((raw, t) => {
        if (raw <= setup.clampMin || raw >= setup.clampMax) return;
        expect(Math.log(1 + centred[yi]![t]!) - Math.log(1 + raw)).toBeCloseTo(
          Math.log(setup.returnScales![yi]!),
          12,
        );
      }),
    );
  });

  it("scales up as it scales down: a mix that earns less than the line reaches it, swings in step", () => {
    // Classes that return 3 points less than the shipped ones, as a low forecast would have it.
    const assetClasses = ASSET_CLASSES.map((c) => ({
      ...c,
      meanReturn: c.meanReturn - 0.03,
    }));
    const low = makeMCInput(engineInput, { numTrials: 30, assetClasses });
    const line = [{ label: "Age 35", rate: 0.1 }];
    const setup = trialSetup({ ...low, centreRates: line }, []);
    for (const k of setup.returnScales!) expect(k).toBeGreaterThan(1);
    const own = calculateMonteCarlo(low).percentileBands[0]!.assumptions!;
    const centred = calculateMonteCarlo({ ...low, centreRates: line })
      .percentileBands[0]!.assumptions!;
    expect(
      geometricMean(centred.expectedReturn, centred.volatility),
    ).toBeCloseTo(0.1, 6);
    // The swing relative to the growth factor does not change.
    expect(centred.volatility / (1 + centred.expectedReturn)).toBeCloseTo(
      own.volatility / (1 + own.expectedReturn),
      12,
    );
  });

  it("a line at or below -100% puts every year on the clamp floor", () => {
    const years = runTrials(
      trialSetup(
        {
          ...base,
          numTrials: 5,
          centreRates: [{ label: "Age 35", rate: -1.5 }],
        },
        [],
      ),
      undefined,
    ).returnsByYear;
    for (const year of years) for (const r of year) expect(r).toBe(-0.5);
  });

  it("the bands' assumptions carry the centred mean and deviation", () => {
    const plain = calculateMonteCarlo(base).percentileBands[0]!.assumptions!;
    const centred = calculateMonteCarlo({ ...base, centreRates })
      .percentileBands[0]!.assumptions!;
    const k = trialSetup({ ...base, centreRates }, []).returnScales![0]!;
    expect(centred.volatility).toBeCloseTo(k * plain.volatility, 12);
    expect(1 + centred.expectedReturn).toBeCloseTo(
      k * (1 + plain.expectedReturn),
      12,
    );
  });

  it("more volatile classes widen the spread and keep the typical run's rate", () => {
    const wide = makeMCInput(engineInput, {
      numTrials: 30,
      assetClasses: ASSET_CLASSES.map((c) => ({
        ...c,
        stdDev: c.stdDev * 1.15,
      })),
    });
    const a = calculateMonteCarlo({ ...base, centreRates }).percentileBands[0]!
      .assumptions!;
    const b = calculateMonteCarlo({ ...wide, centreRates }).percentileBands[0]!
      .assumptions!;
    expect(b.volatility).toBeGreaterThan(a.volatility);
    const gb = geometricMean(b.expectedReturn, b.volatility);
    const ga = geometricMean(a.expectedReturn, a.volatility);
    expect(gb).toBeCloseTo(ga, 12);
  });
});

describe("a trial's returns include its own inflation", () => {
  const horizon = trinityHorizon(30);
  const inputAt = (inflationRate: number) =>
    makeMCInput(
      makeTrinityInput({ currentAge: 35, ...horizon, inflationRate }),
      { numTrials: 20 },
    );
  const draws = (input: ReturnType<typeof inputAt>) =>
    runTrials(trialSetup(input, []), undefined).returnsByYear;

  it("at the plan's rate: every unclamped year is the same draw with the rate on top", () => {
    const flat = draws(inputAt(0));
    const hot = draws(inputAt(0.04));
    const setup = trialSetup(inputAt(0.04), []);
    flat.forEach((year, yi) =>
      year.forEach((r, t) => {
        const want = (1 + r) * 1.04 - 1;
        if (want <= setup.clampMin || want >= setup.clampMax) return;
        expect(hot[yi]![t]!).toBeCloseTo(want, 12);
      }),
    );
  });

  it("with inflation risk: each year's return moves with that trial's inflation at the year's close", () => {
    const input = {
      ...inputAt(0.03),
      inflationRisk: { meanRate: 0.03, stdDev: 0.012 },
    };
    const records = runTrials(trialSetup(input, []), undefined);
    const flat = draws(inputAt(0));
    const byYear = records.inflationRatesByYear;
    byYear
      .slice(1)
      .forEach((rates, yi) =>
        rates.forEach((rate, t) =>
          expect(records.returnsByYear[yi]![t]!).toBeCloseTo(
            (1 + flat[yi]![t]!) * (1 + rate) - 1,
            12,
          ),
        ),
      );
    expect(byYear.length).toBeGreaterThan(1);
  });

  it("the bands' assumptions are the mix's above inflation, with the plan's rate on top", () => {
    const flat = calculateMonteCarlo(inputAt(0)).percentileBands[0]!
      .assumptions!;
    const hot = calculateMonteCarlo(inputAt(0.03)).percentileBands[0]!
      .assumptions!;
    expect(1 + hot.expectedReturn).toBeCloseTo(
      (1 + flat.expectedReturn) * 1.03,
      12,
    );
    expect(hot.volatility).toBeCloseTo(flat.volatility * 1.03, 12);
  });
});
