/** Renders the help and documentation page with guides and contextual tips for using the dashboard. */

import Link from "next/link";
import { PageHeader } from "@/components/ui/page-header";
import { HelpContent } from "@/components/help/help-content";
import { ChatSecurityContent } from "@/components/help/chat-security";
import { FigureChecksContent } from "@/components/help/figure-checks";
import { PageGuideContent } from "@/components/help/page-guide";

export default function HelpPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <PageHeader
        title="Help & Guide"
        subtitle="Everything you need to know to get the most out of Ledgr"
      />
      <HelpContent />
      <PageGuideContent />
      <FigureChecksContent />
      <ChatSecurityContent />
      <div className="pt-4 text-center">
        <Link
          href="/"
          className="text-sm text-blue-600 underline hover:text-blue-700"
        >
          Back to Dashboard
        </Link>
      </div>
    </div>
  );
}
