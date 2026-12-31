"use client";

import { useRouter } from "next/navigation";
import { trpc } from "@/lib/trpc";

/** A demo-only server's bar: the profile shown, and the way back to the chooser. */
export function DemoBanner({ profileName }: { profileName: string }) {
  const router = useRouter();
  const utils = trpc.useUtils();

  return (
    <div className="bg-solid-warning text-on-solid flex items-center justify-center gap-3 px-4 py-1.5 text-center text-sm print:hidden">
      <span className="font-medium">{profileName}</span>
      <button
        onClick={async () => {
          await utils.invalidate();
          router.push("/demo");
        }}
        className="bg-on-solid text-solid-warning-hover rounded px-2 py-0.5 text-xs font-medium transition-opacity hover:opacity-90"
      >
        Switch Profile
      </button>
    </div>
  );
}
