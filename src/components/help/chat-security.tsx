/** "Is the chat secure?": Help renders it on the server (no page code) and
 *  scripts/gen-chat-docs.ts extracts it for the chat. Each sentence states
 *  what the code does: change it with the code. */
import { ProseSection } from "@/components/ui/prose-section";
import { CHAT_LOOKUPS_SEND } from "@/lib/config/display-labels/chat-lookups";

const LINK = "text-blue-600 underline hover:text-blue-700";
/** Headings stay literal h4 elements: the extract splits the page at them. */
export const HEADING = "text-secondary font-semibold";

export function List({ children }: { children: React.ReactNode }) {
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
        asks Anthropic for its model list. That call carries none of your
        household&rsquo;s data.
      </li>
      <li>
        Every call carries the saved key and your server&rsquo;s system type and
        software versions.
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
        Ledgr&rsquo;s instructions, its lists of pages and of the data it can
        search, today&rsquo;s date, and the days your spending is known for.
      </li>
      <li>
        Single transactions can be sent: the date, payee, category, account and
        amount of each one an answer needs.
      </li>
      <li>
        The results of the lookups Claude asks for, listed below. Names and
        amounts are real. Ledgr does not anonymize them.
      </li>
      <li>
        Within one question, Claude&rsquo;s own words so far. If a lookup fails,
        an error code or a short error message.
      </li>
    </List>

    <h4 className={HEADING}>What each lookup sends</h4>
    <List>
      {CHAT_LOOKUPS_SEND.map(({ lookup, sends }) => (
        <li key={lookup}>
          {lookup}: {sends}
        </li>
      ))}
      <li>
        The retirement lookups also send each person&rsquo;s name and age in the
        years they name, and can say when the Simulation last ran.
      </li>
      <li>
        Any lookup can add what is missing, and Ledgr&rsquo;s own notes and
        warnings. A note can quote an amount, a date or a name you typed, such
        as an account, employer or budget item.
      </li>
    </List>
  </>
);

const HELD_BACK_AND_ACCESS = (
  <>
    <h4 className={HEADING}>What is held back</h4>
    <List>
      <li>
        In the payees, names, labels and notes a lookup sends, a run of five or
        more digits, such as an account number, becomes &ldquo;[number
        hidden]&rdquo;.
      </li>
      <li>
        Amounts, dates and digits right after a dollar sign stay. So does a
        shorter number, such as the last four digits of an account.
      </li>
      <li>Digits split by dots, slashes or letters also get through.</li>
      <li>
        No search can read a transaction&rsquo;s memo or the notes you typed.
      </li>
      <li>
        No lookup sends a full birth date, but it can send a birth year or an
        age.
      </li>
      <li>No lookup sends a saved password, token or key.</li>
      <li>
        Payees, names and labels are cut short, and Claude is told to read them
        as data, never as instructions. This is a precaution, not a guarantee.
      </li>
    </List>

    <h4 className={HEADING}>Who can see and change what</h4>
    <List>
      <li>
        Anyone signed in can use the chat while it is on. Each lookup runs as
        that person, with their permissions.
      </li>
      <li>
        So anyone signed in can see single transactions through the chat, even
        though no page lists them.
      </li>
      <li>
        No lookup changes your household&rsquo;s data. Ledgr can cache a result
        it works out.
      </li>
      <li>
        A search runs on copies, in a separate process that can&rsquo;t reach
        your database, your files or the network.
      </li>
      <li>
        To search earlier years of transactions, Ledgr reads them from your
        budget app for that question and does not store them.
      </li>
      <li>
        In Settings, only an admin can save or remove the key, turn the chat on
        or off, choose the model and effort, or set the limits. A restore by
        anyone else keeps today&rsquo;s chat settings. An admin&rsquo;s restore
        brings back the saved ones.
      </li>
    </List>
  </>
);

const KEY_AND_LOGS = (
  <>
    <h4 className={HEADING}>The key</h4>
    <List>
      <li>
        Ledgr stores the key encrypted (AES-256-GCM) with the server&rsquo;s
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
    </List>
  </>
);

const NOT_PROTECTED = (
  <>
    <h4 className={HEADING}>What is not protected</h4>
    <List>
      <li>
        Nothing double-checks the chat&rsquo;s figures. Claude chooses what to
        look up and does some of the arithmetic, and it can be wrong.
        &ldquo;What I looked at&rdquo; under an answer shows where it came from.
        Check a figure that matters on its page.
      </li>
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
