/**
 * Tools page: the server shell for ToolsContent, which loads its own data
 * (no prefetch).
 */

import { Disclaimer } from "@/components/ui/disclaimer";
import { ToolsContent } from "./tools-content";

export default function ToolsPage() {
  return (
    <>
      <ToolsContent />
      <Disclaimer />
    </>
  );
}
