"use client";

import { useRef, useState } from "react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
  ConfirmationDialog,
  ErrorState,
} from "@/components/ui";
import {
  MAX_BACKUP_BYTES,
  getBackupFilename,
  validateAndParseBackup,
  type SyllabusBackupEnvelope,
  type SyllabusBackupMetadata,
} from "@/lib/backup";
import type { SyllabusStoreState } from "@/lib/storage";

export type BackupRestoreCardProps = {
  currentPlansCount: number;
  onExportBackup: () => SyllabusBackupEnvelope;
  onRestoreBackup: (nextState: SyllabusStoreState) => { ok: boolean; error?: string };
};

type PendingRestore = {
  filename: string;
  meta: SyllabusBackupMetadata;
  state: SyllabusStoreState;
  warning: string | null;
};

function formatExportDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function BackupRestoreCard({
  currentPlansCount,
  onExportBackup,
  onRestoreBackup,
}: BackupRestoreCardProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [pendingRestore, setPendingRestore] = useState<PendingRestore | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  function handleExport() {
    if (isProcessing) return;
    setErrorMsg(null);
    setStatusMsg(null);

    try {
      const envelope = onExportBackup();
      const json = JSON.stringify(envelope, null, 2);
      const filename = getBackupFilename();
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.style.display = "none";
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);

      const planWord = envelope.meta.counts.plans === 1 ? "plan" : "plans";
      setStatusMsg(
        `Exported ${envelope.meta.counts.plans} study ${planWord} to ${filename}.`
      );
    } catch {
      setErrorMsg("Could not export your backup file. Please try again.");
    }
  }

  async function handleFileSelected(file: File) {
    if (isProcessing) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setPendingRestore(null);
    setConfirmOpen(false);

    if (file.size <= 0) {
      setErrorMsg("The selected backup file is empty.");
      return;
    }

    if (file.size > MAX_BACKUP_BYTES) {
      setErrorMsg(
        `Backup file is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Maximum supported size is 10 MB.`
      );
      return;
    }

    setIsProcessing(true);
    try {
      const rawText = await file.text();
      const validated = validateAndParseBackup(rawText, file.size);
      if (!validated.ok) {
        setErrorMsg(validated.error);
        return;
      }

      setPendingRestore({
        filename: file.name,
        meta: validated.meta,
        state: validated.state,
        warning: validated.warning,
      });
    } catch {
      setErrorMsg("Failed to read the selected backup file. Please try another file.");
    } finally {
      setIsProcessing(false);
    }
  }

  function handleConfirmRestore() {
    if (!pendingRestore || isProcessing) return;
    setIsProcessing(true);
    setErrorMsg(null);

    try {
      const result = onRestoreBackup(pendingRestore.state);
      if (!result.ok) {
        setConfirmOpen(false);
        setErrorMsg(
          result.error ??
            "Restore failed because local storage could not be updated. Your existing data was preserved."
        );
        return;
      }

      const planCount = pendingRestore.meta.counts.plans;
      const planWord = planCount === 1 ? "study plan" : "study plans";
      setStatusMsg(`Restored ${planCount} ${planWord} from ${pendingRestore.filename}.`);
      setPendingRestore(null);
      setConfirmOpen(false);
    } finally {
      setIsProcessing(false);
    }
  }

  return (
    <section aria-label="Backup and restore" className="space-y-4">
      <Card padding="md" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <CardHeader className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-base">Backup &amp; data portability</CardTitle>
              <Badge variant="outline" size="sm">
                JSON · Local storage
              </Badge>
            </div>
            <CardDescription>
              Export all study plans, progress, notes, bookmarks, flashcards, quizzes, and activity
              to a JSON file, or restore a previous backup.
            </CardDescription>
          </CardHeader>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              aria-label="Select backup JSON file"
              className="hidden"
              disabled={isProcessing}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void handleFileSelected(file);
              }}
            />
            <Button
              variant="outline"
              size="sm"
              loading={isProcessing}
              onClick={handleExport}
            >
              Export backup
            </Button>
            <Button
              variant="secondary"
              size="sm"
              loading={isProcessing}
              onClick={() => fileInputRef.current?.click()}
            >
              Import backup
            </Button>
          </div>
        </div>

        {statusMsg && (
          <div
            role="status"
            className="rounded-[var(--radius-md)] border border-teal/40 bg-teal/10 px-4 py-2.5 text-xs font-mono text-teal flex flex-wrap items-center justify-between gap-2"
          >
            <span>{statusMsg}</span>
            <button
              type="button"
              onClick={() => setStatusMsg(null)}
              className="text-teal/90 hover:text-teal underline cursor-pointer rounded px-1.5 py-1 min-h-8 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal"
            >
              Dismiss
            </button>
          </div>
        )}

        {errorMsg && (
          <ErrorState
            title="Backup operation failed"
            message={errorMsg}
            onRetry={() => setErrorMsg(null)}
            retryLabel="Dismiss"
          />
        )}

        {pendingRestore && (
          <CardContent className="rounded-[var(--radius-md)] bg-ink border border-highlighter/40 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-highlighter">
                  Backup ready to restore
                </p>
                <p className="font-display text-sm font-semibold text-paper mt-0.5 break-all">
                  {pendingRestore.filename}
                </p>
              </div>
              <span className="font-mono text-xs text-paper-dim">
                Exported {formatExportDate(pendingRestore.meta.exportedAt)}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs font-mono">
              <div className="rounded-[var(--radius-sm)] bg-ink-raised border border-ink-line px-2.5 py-1.5">
                <span className="text-paper-dim block text-[10px] uppercase">Plans</span>
                <span className="text-paper font-semibold">{pendingRestore.meta.counts.plans}</span>
              </div>
              <div className="rounded-[var(--radius-sm)] bg-ink-raised border border-ink-line px-2.5 py-1.5">
                <span className="text-paper-dim block text-[10px] uppercase">Notes</span>
                <span className="text-paper font-semibold">{pendingRestore.meta.counts.notes}</span>
              </div>
              <div className="rounded-[var(--radius-sm)] bg-ink-raised border border-ink-line px-2.5 py-1.5">
                <span className="text-paper-dim block text-[10px] uppercase">Bookmarks &amp; links</span>
                <span className="text-paper font-semibold">
                  {pendingRestore.meta.counts.bookmarks + pendingRestore.meta.counts.materials}
                </span>
              </div>
              <div className="rounded-[var(--radius-sm)] bg-ink-raised border border-ink-line px-2.5 py-1.5">
                <span className="text-paper-dim block text-[10px] uppercase">Quiz attempts</span>
                <span className="text-paper font-semibold">
                  {pendingRestore.meta.counts.quizAttempts}
                </span>
              </div>
            </div>

            {pendingRestore.warning && (
              <p className="text-xs font-mono text-highlighter">
                Notice: {pendingRestore.warning}
              </p>
            )}

            <p className="text-xs text-paper-dim leading-relaxed">
              Restoring in <strong>Replace mode</strong> will overwrite your current browser data (
              {currentPlansCount} {currentPlansCount === 1 ? "plan" : "plans"} currently saved).
            </p>

            <div className="flex flex-wrap items-center justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setPendingRestore(null)}
                disabled={isProcessing}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => setConfirmOpen(true)}
                loading={isProcessing}
              >
                Replace &amp; restore workspace
              </Button>
            </div>
          </CardContent>
        )}
      </Card>

      <ConfirmationDialog
        open={confirmOpen && pendingRestore !== null}
        title="Replace current workspace data?"
        description={
          pendingRestore
            ? `This will permanently replace your current ${currentPlansCount} saved study ${
                currentPlansCount === 1 ? "plan" : "plans"
              } with ${pendingRestore.meta.counts.plans} ${
                pendingRestore.meta.counts.plans === 1 ? "plan" : "plans"
              } from "${pendingRestore.filename}". Consider exporting a backup first.`
            : ""
        }
        confirmLabel="Confirm restore"
        cancelLabel="Keep current data"
        variant="danger"
        loading={isProcessing}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirmRestore}
      />
    </section>
  );
}
