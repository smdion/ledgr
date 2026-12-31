"use client";

/** The wizard's first step: start setting up, or restore a backup. */

import { Button } from "@/components/ui/button";

export function WelcomeStep({
  onNext,
  onRestore,
}: {
  onNext: () => void;
  onRestore: () => void;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-6 py-8 text-center">
      <div className="text-primary text-4xl font-bold">Welcome to Ledgr!</div>
      <p className="text-muted max-w-md text-lg">
        Tell Ledgr about your household, your pay and your retirement. You end
        with a first answer: will your money last?
      </p>
      <Button onClick={onNext} className="min-h-11">
        Get Started
      </Button>
      <div className="flex w-full max-w-xs items-center gap-3">
        <div className="bg-surface-strong h-px flex-1" />
        <span className="text-muted text-sm">or</span>
        <div className="bg-surface-strong h-px flex-1" />
      </div>
      <Button variant="secondary" onClick={onRestore} className="min-h-11">
        Restore from Backup
      </Button>
    </div>
  );
}
