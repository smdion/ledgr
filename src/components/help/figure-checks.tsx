/** "How Ledgr checks its figures": Help renders it on the server and
 *  scripts/gen-chat-docs.ts extracts it for the chat. Its counts come from
 *  docs/CALCULATIONS.md (pnpm docs:update writes them; docs:verify checks). */
import { ProseSection } from "@/components/ui/prose-section";
import COUNTS from "@/lib/generated/figure-checks.json";
import { HEADING, List } from "./chat-security";

type Counts = typeof COUNTS;

export function FigureChecksContent({ counts = COUNTS }: { counts?: Counts }) {
  const c = counts;
  return (
    <ProseSection title="How Ledgr checks its figures">
      <p>
        Ledgr lists {c.calculations} calculations, with what decides the right
        answer and which tests there are. This sums up that list.
      </p>

      <h4 className={HEADING}>Tested against outside sources</h4>
      <List>
        <li>
          {c.verified} calculations follow a law or publication that was read
          and checked against the rule. {c.unverified} more cite a source that
          is not checked yet.
        </li>
        <li>
          {c.lawHandWorked} calculations that follow a law or publication have
          test cases worked out by hand from it, not by running Ledgr.
        </li>
        <li>
          Of all the hand-worked cases, Ledgr&rsquo;s own rules included,{" "}
          {c.passingCases} pass. {c.expectedFailures} more are known to fail
          today, and each names the change that fixes it.
        </li>
        <li>
          A rule checked against its source tells you the rule is right, not
          that the code follows it.
        </li>
      </List>

      <h4 className={HEADING}>Ledgr&rsquo;s own rules</h4>
      <List>
        <li>
          {c.ownRules} calculations are Ledgr&rsquo;s own rule, where no law
          sets the answer, such as the order of steps in each projected year.
        </li>
        <li>
          {c.arithmetic} more are plain arithmetic on the other figures, such as
          a total.
        </li>
        <li>
          {c.ruleHandWorked} of these have test cases worked out by hand from
          the written rule, not by running Ledgr.
        </li>
      </List>

      <h4 className={HEADING}>What is tested only against Ledgr itself</h4>
      <List>
        <li>
          {c.ownOutputOnly} calculations have no test against an answer worked
          out apart from Ledgr. Their tests hold Ledgr&rsquo;s own results in
          place or check a range, and a few have none.
        </li>
        <li>A mistake in the code can pass such a test.</li>
      </List>

      <h4 className={HEADING}>What is left out</h4>
      <List>
        <li>
          Ledgr does not apply {c.notModelled} rules that a law or publication
          sets, such as state income tax. A household they touch gets figures
          that leave them out.
        </li>
        <li>
          Each calculation lists its known gaps. When the chat is on, ask it how
          a figure is worked out to see them.
        </li>
      </List>

      <h4 className={HEADING}>Forecasts, not predictions</h4>
      <List>
        <li>
          The Projection and the Simulation are forecasts. They work from your
          data and settings, and from assumptions such as return and inflation
          rates.
        </li>
        <li>
          They show what follows if those assumptions hold. Markets, laws and
          your life will differ, so no figure is a promise.
        </li>
        <li>
          The Simulation&rsquo;s success rate is the share of its random-return
          trials that last. It holds only as far as those trials resemble the
          years ahead.
        </li>
      </List>
    </ProseSection>
  );
}
