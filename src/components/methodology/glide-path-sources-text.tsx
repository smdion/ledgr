import { SIMULATION_METHOD_FIGURES } from "@/lib/config/display-labels/simulation-method-figures";
const { presets, moneyGuyLast, moneyGuyChange } = SIMULATION_METHOD_FIGURES;

/** What each mix a profile can pick is based on. */
export function GlidePathSourcesText() {
  return (
    <>
      <h4 className="text-secondary mt-4 font-semibold">The glide paths</h4>
      <p>
        A glide path is only a mix of asset classes by age, with no return
        figures of its own. Settings links each built-in one&apos;s source:
      </p>
      <ul className="list-disc space-y-1.5 pl-5">
        <li>
          <strong>{presets.aggressive}</strong> — Vanguard&apos;s Target
          Retirement Growth Trusts.
        </li>
        <li>
          <strong>{presets.default}</strong> — Vanguard&apos;s standard Target
          Retirement Funds. Both follow your retirement age.
        </li>
        <li>
          <strong>{presets.conservative}</strong> — John C. Bogle&apos;s rough
          guide that your share in bonds equals your age, but never with more
          stocks than {presets.default}.
        </li>
      </ul>
      <p>
        <strong>{presets.moneyGuy}</strong> is not a mix of its own. Money Guy
        publishes a growth rate by age, not shares of stocks and bonds. The plan
        and a typical run grow at its rate for the primary person&apos;s age
        today. From the year they turn {moneyGuyLast.age}, they grow at{" "}
        {moneyGuyLast.rate}. {moneyGuyChange} The swings come from{" "}
        {presets.default}. The rates are not Vanguard&apos;s forecast.
      </p>
      <p>
        <strong>{presets.typedRates}</strong> is not a mix either. The household
        types the growth rates, and the swings come from {presets.default}.
      </p>
    </>
  );
}
