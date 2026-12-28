"use client";

import { useRouter } from "next/navigation";
import { trpc } from "@/lib/trpc";

export function DemoBanner({
  profileName,
  isDemoOnly,
}: {
  profileName: string;
  isDemoOnly?: boolean;
}) {
  const router = useRouter();
  const utils = trpc.useUtils();
  const deactivateDemo = trpc.demo.deactivateDemo.useMutation();

  return (
    <div className="bg-solid-warning text-on-solid flex items-center justify-center gap-3 px-4 py-1.5 text-center text-sm print:hidden">
      <span className="font-medium">
        {isDemoOnly ? profileName : `Demo Mode — ${profileName}`}
      </span>
      <button
        onClick={async () => {
          if (isDemoOnly) {
            // In demo-only mode, go to profile chooser
            await utils.invalidate();
            router.push("/demo");
          } else {
            // In normal mode, exit demo and return to real data. The
            // cookie is HttpOnly: only the server can clear it.
            await deactivateDemo.mutateAsync();
            await utils.invalidate();
            router.push("/");
            router.refresh();
          }
        }}
        className="bg-on-solid text-solid-warning-hover rounded px-2 py-0.5 text-xs font-medium transition-opacity hover:opacity-90"
      >
        {isDemoOnly ? "Switch Profile" : "Exit Demo"}
      </button>
    </div>
  );
}
