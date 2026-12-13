/** "What each page shows": Help lists the pages from the list the chat reads. */
import { ProseSection } from "@/components/ui/prose-section";
import { cardsSentence, PAGE_CONTENTS } from "@/lib/config/page-contents";
import { List } from "./chat-security";

export function PageGuideContent() {
  return (
    <ProseSection title="What each page shows">
      <List>
        {PAGE_CONTENTS.map(({ page, shows, cards }) => (
          <li key={page}>
            <strong>{page}:</strong> {shows}
            {cardsSentence(cards)}
          </li>
        ))}
      </List>
    </ProseSection>
  );
}
