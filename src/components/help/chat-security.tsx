/** "Is the chat secure?": Help renders it on the server (no page code) and
 *  scripts/gen-chat-docs.ts extracts it for the chat. Each sentence states
 *  what the code does: change it with the code. */
import { ProseSection } from "@/components/ui/prose-section";

const LINK = "text-blue-600 underline hover:text-blue-700";
/** Headings stay literal h4 elements: the extract splits the page at them. */
const HEADING = "text-secondary font-semibold";

function List({ children }: { children: React.ReactNode }) {
  return <ul className="ml-2 list-inside list-disc space-y-1">{children}</ul>;
}

function External({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINK}>
      {children}
    </a>
  );
}

// The parts are elements, not components: the extract reads their children.

const WHERE_AND_WHAT = (
  <>
    <h4 className={HEADING}>Where it goes</h4>
    <List>
      <li>
        When someone asks a question, your Ledgr server sends it to Anthropic,
        which runs the Claude models. Your browser talks only to Ledgr.
      </li>
      <li>
        Claude can use only Ledgr&rsquo;s own lookups. It has no web search.
      </li>
      <li>
        Ledgr asks Anthropic to cache each request, so the next step can reuse
        it.
      </li>
      <li>
        When an admin opens or changes the chat&rsquo;s model settings, Ledgr
        asks Anthropic for its model list. That call carries the key and none of
        your data.
      </li>
      <li>On a demo server, or with a demo profile open, the chat is off.</li>
    </List>

    <h4 className={HEADING}>What is sent</h4>
    <List>
      <li>
        Your question and the earlier messages of the open conversation. Nothing
        you type is hidden or changed, apart from spaces at either end.
      </li>
      <li>
        Ledgr&rsquo;s glossary and instructions, today&rsquo;s date and the
        names of the active profiles.
      </li>
      <li>
        Net worth lookups: each year end&rsquo;s net worth, assets, liabilities,
        accounts total, cash, home, mortgage, other assets and liabilities,
        gross income and taxes paid.
      </li>
      <li>
        Paycheck lookups: each person&rsquo;s name, salary, pay, pay dates and
        deductions by name, employer names in notes, filing status and household
        tax.
      </li>
      <li>
        Budget lookups: profile, column, category and item names, their amounts
        and monthly take-home pay.
      </li>
      <li>
        Retirement lookups: names, years and ages, salary raises, balances,
        spending amounts, withdrawals, filing status, plan settings, verdicts,
        success rates and warnings.
      </li>
      <li>
        Lookups on how a figure is worked out send Ledgr&rsquo;s own
        documentation only.
      </li>
      <li>Names and amounts are real. Ledgr does not anonymize them.</li>
    </List>
  </>
);

const HELD_BACK_AND_ACCESS = (
  <>
    <h4 className={HEADING}>What is held back</h4>
    <List>
      <li>
        In lookup results and answers, a run of five or more digits in text,
        such as an account number, becomes &ldquo;[number hidden]&rdquo;.
      </li>
      <li>
        Amounts, dates and digits right after a dollar sign stay. So does a
        shorter number, such as the last four digits of an account.
      </li>
      <li>Digits split by dots or slashes also get through.</li>
      <li>
        No lookup sends memos, bank transactions, birth dates, or saved
        passwords, tokens or keys.
      </li>
      <li>
        Names and labels are marked as typed text and cut short, so Claude reads
        them as data. This is a precaution, not a guarantee.
      </li>
    </List>

    <h4 className={HEADING}>Who can see and change what</h4>
    <List>
      <li>
        Anyone signed in can use the chat while it is on. Each lookup runs as
        that person, with their permissions.
      </li>
      <li>
        No lookup changes your household&rsquo;s data. Ledgr can cache a result
        it works out.
      </li>
      <li>
        In Settings, only an admin can save or remove the key, turn the chat on
        or off, choose the model and effort, or set the limits. Restoring a
        saved version or a backup also restores its chat on or off, model and
        limits. The version permission is enough for that.
      </li>
    </List>
  </>
);

const KEY_AND_LOGS = (
  <>
    <h4 className={HEADING}>The key</h4>
    <List>
      <li>
        Ledgr stores the key encrypted (AES-256-GCM) with your server&rsquo;s
        ENCRYPTION_KEY. It never sends the saved key back to the browser.
      </li>
      <li>
        Saved versions and an admin&rsquo;s backup file hold the encrypted copy,
        and an admin can see it in Raw Data.
      </li>
      <li>
        Removing the key leaves those copies, and an admin&rsquo;s restore can
        bring one back. Revoke the key at Anthropic too.
      </li>
      <li>
        Encryption protects a copied database. It does not protect against
        someone who controls your server.
      </li>
    </List>

    <h4 className={HEADING}>What Ledgr keeps and logs</h4>
    <List>
      <li>
        Ledgr does not save conversations. Closing the panel or reloading the
        page clears it.
      </li>
      <li>
        It keeps each person&rsquo;s count of questions for the day, for the
        daily limit.
      </li>
      <li>
        The chat logs token counts and error codes, not your question, the
        answer or lookup results.
      </li>
      <li>
        If a lookup fails unexpectedly, Ledgr&rsquo;s error log records the
        error message, which can include stored data.
      </li>
      <li>
        Server settings can change this. ANTHROPIC_LOG set to debug writes whole
        requests to the log. ANTHROPIC_BASE_URL sends requests and the key to
        another address.
      </li>
    </List>
  </>
);

const NOT_PROTECTED = (
  <>
    <h4 className={HEADING}>What is not protected</h4>
    <List>
      <li>
        Ledgr can&rsquo;t control what Anthropic does with what it receives.
        Your account&rsquo;s terms with Anthropic set that. Read Anthropic on{" "}
        <External href="https://platform.claude.com/docs/en/manage-claude/api-and-data-retention">
          API data retention
        </External>{" "}
        and its{" "}
        <External href="https://www.anthropic.com/legal/commercial-terms">
          commercial terms
        </External>
        .
      </li>
      <li>
        Hide amounts masks dollar amounts on your screen, the chat&rsquo;s
        included. The chat still sends the real amounts to Anthropic.
      </li>
      <li>
        HTTPS between your browser and Ledgr depends on how your server is set
        up.
      </li>
    </List>
  </>
);

export function ChatSecurityContent() {
  return (
    <ProseSection title="Is the chat secure?">
      <p>
        This says what the chat sends, what it keeps and what it does not
        protect. The chat is off until an admin saves an Anthropic API key.
      </p>
      {WHERE_AND_WHAT}
      {HELD_BACK_AND_ACCESS}
      {KEY_AND_LOGS}
      {NOT_PROTECTED}
    </ProseSection>
  );
}
