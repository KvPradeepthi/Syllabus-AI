"use client";

import { Badge, Button } from "@/components/ui";

export type PwaStatusBarProps = {
  isOnline: boolean;
  canInstall: boolean;
  updateAvailable: boolean;
  onInstall: () => void;
  onDismissInstall: () => void;
  onApplyUpdate: () => void;
  onDismissUpdate: () => void;
};

export function PwaStatusBar({
  isOnline,
  canInstall,
  updateAvailable,
  onInstall,
  onDismissInstall,
  onApplyUpdate,
  onDismissUpdate,
}: PwaStatusBarProps) {
  if (isOnline && !canInstall && !updateAvailable) {
    return null;
  }

  return (
    <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 pt-4 space-y-2.5">
      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[var(--radius-lg)] border border-highlighter/40 bg-highlighter/10 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs sm:text-sm"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="accent" size="sm" dot>
              Offline mode
            </Badge>
            <span className="text-paper leading-relaxed">
              Saved study plans, notes, flashcards, quizzes, analytics, and backup remain
              available. AI plan generation requires internet.
            </span>
          </div>
        </div>
      )}

      {updateAvailable && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-[var(--radius-lg)] border border-teal/40 bg-teal/10 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm"
        >
          <span className="text-paper">
            A new version of <strong className="text-teal">SyllabusAI</strong> is ready. Reload
            when convenient to update.
          </span>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="ghost" size="sm" onClick={onDismissUpdate}>
              Later
            </Button>
            <Button variant="secondary" size="sm" onClick={onApplyUpdate}>
              Update &amp; reload
            </Button>
          </div>
        </div>
      )}

      {canInstall && (
        <div
          role="region"
          aria-label="Install SyllabusAI app"
          className="rounded-[var(--radius-lg)] border border-ink-line bg-ink-raised px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm"
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="outline" size="sm">
              Installable app
            </Badge>
            <span className="text-paper-dim">
              Install SyllabusAI on your device for quick launch and offline study access.
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="ghost" size="sm" onClick={onDismissInstall}>
              Dismiss
            </Button>
            <Button variant="primary" size="sm" onClick={onInstall}>
              Install app
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
