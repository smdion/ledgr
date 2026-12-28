import { SIMULATION_METHOD_FIGURES } from "@/lib/config/display-labels/simulation-method-figures";
const { presets } = SIMULATION_METHOD_FIGURES;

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
        publishes yearly growth rates, not shares of stocks and bonds. A typical
        run grows at those rates, and its swings come from {presets.default}.
        The rates are Money Guy&apos;s own, not Vanguard&apos;s forecasts.
      </p>
    </>
  );
}
