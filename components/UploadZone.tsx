"use client";

import { useCallback, useId, useRef, useState, useEffect } from "react";
import {
  FILE_INPUT_ACCEPT,
  MAX_UPLOAD_MB,
  validateStudyTextInput,
  validateUploadFile,
} from "@/lib/gemini-config";

const LOADING_MESSAGES = [
  "Reading your material...",
  "Understanding the concepts...",
  "Building your study timeline...",
  "Drafting flashcards...",
  "Writing quiz questions...",
  "Finalizing your study suite...",
] as const;

type Props = {
  onSubmitFile: (file: File) => void;
  onSubmitText: (text: string) => void;
  loading: boolean;
  error: string | null;
  isOnline?: boolean;
  onClearError?: () => void;
  onBackToDashboard?: () => void;
};

export default function UploadZone({
  onSubmitFile,
  onSubmitText,
  loading,
  error,
  isOnline = true,
  onClearError,
  onBackToDashboard,
}: Props) {
  const [dragOver, setDragOver] = useState(false);
  const [pastedText, setPastedText] = useState("");
  const [mode, setMode] = useState<"file" | "text">("file");
  const [msgIndex, setMsgIndex] = useState(0);
  const [validationError, setValidationError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const dropzoneHintId = useId();
  const errorId = useId();

  useEffect(() => {
    if (!loading) return;

    const interval = setInterval(() => {
      setMsgIndex((prev) => (prev + 1) % LOADING_MESSAGES.length);
    }, 3000);
    return () => clearInterval(interval);
  }, [loading]);

  const submitValidatedFile = useCallback(
    (file: File) => {
      if (loading) return;
      if (!isOnline) {
        setValidationError(
          "You are currently offline. Internet connectivity is required to generate a study plan with Gemini."
        );
        return;
      }
      const validation = validateUploadFile(file);
      if (!validation.ok) {
        setValidationError(validation.error);
        onClearError?.();
        return;
      }
      setValidationError(null);
      setMsgIndex(0);
      onSubmitFile(file);
    },
    [isOnline, loading, onClearError, onSubmitFile]
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      if (loading || !isOnline) return;
      const file = e.dataTransfer.files?.[0];
      if (file) submitValidatedFile(file);
    },
    [isOnline, loading, submitValidatedFile]
  );

  function handleTextSubmit() {
    if (loading) return;
    if (!isOnline) {
      setValidationError(
        "You are currently offline. Reconnect to the internet to generate a study plan — your notes are kept safely here."
      );
      return;
    }
    const textCheck = validateStudyTextInput(pastedText);
    if (!textCheck.ok) {
      setValidationError(textCheck.error);
      onClearError?.();
      return;
    }
    setValidationError(null);
    setMsgIndex(0);
    onSubmitText(textCheck.text);
  }

  const displayedError = validationError ?? error;
  const activeMessage = loading ? LOADING_MESSAGES[msgIndex] : LOADING_MESSAGES[0];
  const fileUploadDisabled = loading || !isOnline;

  return (
    <div className="w-full max-w-2xl mx-auto">
      <div className="flex items-start justify-between gap-4 mb-8">
        <div>
          <p className="font-mono text-xs tracking-widest text-highlighter uppercase mb-2">
            SyllabusAI
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold leading-tight text-paper">
            Turn <span className="mark">chaos</span> into a study plan.
          </h1>
        </div>
        {onBackToDashboard && (
          <button
            type="button"
            onClick={onBackToDashboard}
            disabled={loading}
            className="shrink-0 min-h-9 font-mono text-xs uppercase tracking-wide text-paper-dim hover:text-paper border border-ink-line rounded-full px-3 py-1.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter disabled:opacity-45 cursor-pointer"
          >
            ← Dashboard
          </button>
        )}
      </div>
      <p className="text-paper-dim mb-8 leading-relaxed">
        Drop in a messy syllabus PDF or a pile of lecture notes. In seconds you get a study
        timeline, flashcards, and a 5-question quiz — generated and graded live.
      </p>

      {!isOnline && (
        <div
          role="status"
          aria-live="polite"
          className="mb-4 rounded-xl border border-highlighter/40 bg-highlighter/10 px-4 py-3 text-xs sm:text-sm text-paper"
        >
          <span className="font-mono uppercase tracking-wide text-highlighter font-semibold mr-2">
            Offline
          </span>
          Internet connection is required to run AI syllabus generation. Any pasted notes stay
          preserved here, and your saved study plans remain accessible from the Dashboard.
        </div>
      )}

      <div className="flex gap-2 mb-4" role="group" aria-label="Input method">
        <button
          type="button"
          disabled={loading}
          aria-pressed={mode === "file"}
          onClick={() => {
            setMode("file");
            setValidationError(null);
          }}
          className={`min-h-9 sm:min-h-8 font-mono text-xs uppercase tracking-wide px-3.5 py-1.5 rounded-full border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter disabled:opacity-50 disabled:cursor-not-allowed ${
            mode === "file"
              ? "bg-highlighter text-ink border-highlighter"
              : "border-ink-line text-paper-dim hover:border-paper-dim"
          }`}
        >
          Upload file
        </button>
        <button
          type="button"
          disabled={loading}
          aria-pressed={mode === "text"}
          onClick={() => {
            setMode("text");
            setValidationError(null);
          }}
          className={`min-h-9 sm:min-h-8 font-mono text-xs uppercase tracking-wide px-3.5 py-1.5 rounded-full border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter disabled:opacity-50 disabled:cursor-not-allowed ${
            mode === "text"
              ? "bg-highlighter text-ink border-highlighter"
              : "border-ink-line text-paper-dim hover:border-paper-dim"
          }`}
        >
          Paste text
        </button>
      </div>

      {mode === "file" ? (
        <div
          role="button"
          tabIndex={fileUploadDisabled ? -1 : 0}
          aria-disabled={fileUploadDisabled}
          aria-label="Upload syllabus file"
          aria-describedby={displayedError ? `${dropzoneHintId} ${errorId}` : dropzoneHintId}
          onDragOver={(e) => {
            e.preventDefault();
            if (!fileUploadDisabled) setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => {
            if (!fileUploadDisabled) inputRef.current?.click();
          }}
          onKeyDown={(e) => {
            if (!fileUploadDisabled && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          className={`relative rounded-2xl border-2 border-dashed p-6 sm:p-12 text-center transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter ${
            fileUploadDisabled ? "cursor-not-allowed opacity-60 border-ink-line" : "cursor-pointer"
          } ${
            dragOver && !fileUploadDisabled ? "border-highlighter bg-ink-raised" : "border-ink-line hover:border-paper-dim"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            tabIndex={-1}
            aria-hidden="true"
            accept={FILE_INPUT_ACCEPT}
            disabled={fileUploadDisabled}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) submitValidatedFile(file);
            }}
          />
          <p className="font-display text-lg text-paper mb-2">
            {!isOnline
              ? "Reconnect to upload for AI generation"
              : dragOver
                ? "Drop it."
                : "Drag your syllabus here"}
          </p>
          <p id={dropzoneHintId} className="text-paper-dim text-sm">
            or click to browse — PDF, TXT, MD, or image (max {MAX_UPLOAD_MB} MB)
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <textarea
            aria-label="Paste lecture notes or syllabus text"
            aria-invalid={displayedError ? true : undefined}
            aria-describedby={displayedError ? errorId : undefined}
            value={pastedText}
            onChange={(e) => {
              setPastedText(e.target.value);
              if (validationError) setValidationError(null);
            }}
            placeholder="Paste your lecture notes or syllabus text here..."
            rows={8}
            disabled={loading}
            className="w-full rounded-xl bg-ink-raised border border-ink-line p-4 text-paper placeholder:text-paper-dim/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter focus-visible:border-highlighter resize-none disabled:opacity-60"
          />
          <button
            type="button"
            onClick={handleTextSubmit}
            disabled={!pastedText.trim() || loading || !isOnline}
            className="w-full rounded-xl bg-highlighter text-ink font-medium py-3 disabled:opacity-40 transition-opacity hover:opacity-90 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter focus-visible:ring-offset-2 focus-visible:ring-offset-ink"
          >
            {isOnline ? "Generate study suite" : "Internet connection required"}
          </button>
        </div>
      )}

      {loading && (
        <div className="mt-6 flex items-center gap-3 text-paper-dim font-mono text-sm" aria-live="polite">
          <span aria-hidden="true" className="inline-block h-2 w-2 rounded-full bg-highlighter animate-pulse" />
          {activeMessage}
        </div>
      )}

      {displayedError && (
        <div
          id={errorId}
          role="alert"
          className="mt-6 rounded-xl border border-coral/40 bg-coral/10 p-4 text-coral text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
        >
          <span>{displayedError}</span>
          {(onClearError || validationError) && (
            <button
              type="button"
              onClick={() => {
                setValidationError(null);
                onClearError?.();
              }}
              className="shrink-0 font-mono text-xs uppercase tracking-wide border border-coral/40 hover:border-coral rounded-lg px-3 py-1.5 transition-colors text-coral cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-coral"
            >
              Try again
            </button>
          )}
        </div>
      )}

      <p className="mt-4 text-xs text-paper-dim leading-relaxed">
        Privacy notice: Uploaded files and pasted text are sent to Google Gemini solely to
        generate your study suite and are not stored on a SyllabusAI database. Your plans, notes,
        flashcards, and quiz results stay locally in this browser.
      </p>

      <div className="mt-16 grid grid-cols-1 md:grid-cols-3 gap-6 border-t border-ink-line/40 pt-10">
        <div className="flex flex-col items-center md:items-start text-center md:text-left">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-raised border border-highlighter font-mono text-xs text-highlighter mb-3">
            1
          </div>
          <h3 className="font-display text-sm font-medium text-paper mb-1">Upload Material</h3>
          <p className="text-xs text-paper-dim leading-relaxed">
            Drag in a messy PDF syllabus, notes, or paste raw study text directly.
          </p>
        </div>
        <div className="flex flex-col items-center md:items-start text-center md:text-left">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-raised border border-highlighter font-mono text-xs text-highlighter mb-3">
            2
          </div>
          <h3 className="font-display text-sm font-medium text-paper mb-1">AI Transforms</h3>
          <p className="text-xs text-paper-dim leading-relaxed">
            Google Gemini structures your content into a timeline, flashcards, and a quiz.
          </p>
        </div>
        <div className="flex flex-col items-center md:items-start text-center md:text-left">
          <div className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-raised border border-highlighter font-mono text-xs text-highlighter mb-3">
            3
          </div>
          <h3 className="font-display text-sm font-medium text-paper mb-1">Study & Master</h3>
          <p className="text-xs text-paper-dim leading-relaxed">
            Track your study hours, flip through terms, and take the instantly-graded quiz.
          </p>
        </div>
      </div>
    </div>
  );
}
