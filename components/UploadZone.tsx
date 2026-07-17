"use client";

import { useCallback, useRef, useState, useEffect } from "react";

type Props = {
  onSubmitFile: (file: File) => void;
  onSubmitText: (text: string) => void;
  loading: boolean;
  error: string | null;
  onClearError?: () => void;
};

export default function UploadZone({ onSubmitFile, onSubmitText, loading, error, onClearError }: Props) {
  const [dragOver, setDragOver] = useState(false);
  const [pastedText, setPastedText] = useState("");
  const [mode, setMode] = useState<"file" | "text">("file");
  const inputRef = useRef<HTMLInputElement>(null);

  const messages = [
    "Reading your material...",
    "Understanding the concepts...",
    "Building your study timeline...",
    "Drafting flashcards...",
    "Writing quiz questions...",
    "Finalizing your study suite..."
  ];
  const [msgIndex, setMsgIndex] = useState(0);

  useEffect(() => {
    if (!loading) {
      setMsgIndex(0);
      return;
    }
    const interval = setInterval(() => {
      setMsgIndex((prev) => (prev + 1) % messages.length);
    }, 3000);
    return () => clearInterval(interval);
  }, [loading]);

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setDragOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file) onSubmitFile(file);
    },
    [onSubmitFile]
  );

  return (
    <div className="w-full max-w-2xl mx-auto">
      <div className="flex items-baseline justify-between mb-8">
        <div>
          <p className="font-mono text-xs tracking-widest text-highlighter uppercase mb-2">
            SyllabusAI
          </p>
          <h1 className="font-display text-4xl sm:text-5xl font-semibold leading-tight text-paper">
            Turn <span className="mark">chaos</span> into a study plan.
          </h1>
        </div>
      </div>
      <p className="text-paper-dim mb-8 leading-relaxed">
        Drop in a messy syllabus PDF or a pile of lecture notes. In seconds you get a study
        timeline, flashcards, and a 5-question quiz — generated and graded live.
      </p>

      <div className="flex gap-2 mb-4">
        <button
          onClick={() => setMode("file")}
          className={`font-mono text-xs uppercase tracking-wide px-3 py-1.5 rounded-full border transition-colors ${
            mode === "file"
              ? "bg-highlighter text-ink border-highlighter"
              : "border-ink-line text-paper-dim hover:border-paper-dim"
          }`}
        >
          Upload file
        </button>
        <button
          onClick={() => setMode("text")}
          className={`font-mono text-xs uppercase tracking-wide px-3 py-1.5 rounded-full border transition-colors ${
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
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={handleDrop}
          onClick={() => inputRef.current?.click()}
          className={`relative cursor-pointer rounded-2xl border-2 border-dashed p-6 sm:p-12 text-center transition-colors ${
            dragOver ? "border-highlighter bg-ink-raised" : "border-ink-line hover:border-paper-dim"
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".pdf,.txt,.md,image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onSubmitFile(file);
            }}
          />
          <p className="font-display text-lg text-paper mb-2">
            {dragOver ? "Drop it." : "Drag your syllabus here"}
          </p>
          <p className="text-paper-dim text-sm">or click to browse — PDF, text, or image</p>
        </div>
      ) : (
        <div className="space-y-3">
          <textarea
            value={pastedText}
            onChange={(e) => setPastedText(e.target.value)}
            placeholder="Paste your lecture notes or syllabus text here..."
            rows={8}
            className="w-full rounded-xl bg-ink-raised border border-ink-line p-4 text-paper placeholder:text-paper-dim/60 focus:outline-none focus:border-highlighter resize-none"
          />
          <button
            onClick={() => pastedText.trim() && onSubmitText(pastedText)}
            disabled={!pastedText.trim() || loading}
            className="w-full rounded-xl bg-highlighter text-ink font-medium py-3 disabled:opacity-40 transition-opacity hover:opacity-90"
          >
            Generate study suite
          </button>
        </div>
      )}

      {loading && (
        <div className="mt-6 flex items-center gap-3 text-paper-dim font-mono text-sm">
          <span className="inline-block h-2 w-2 rounded-full bg-highlighter animate-pulse" />
          {messages[msgIndex]}
        </div>
      )}

      {error && (
        <div className="mt-6 rounded-xl border border-coral/40 bg-coral/10 p-4 text-coral text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <span>{error}</span>
          {onClearError && (
            <button
              onClick={onClearError}
              className="shrink-0 font-mono text-xs uppercase tracking-wide border border-coral/40 hover:border-coral rounded-lg px-3 py-1.5 transition-colors text-coral"
            >
              Try again
            </button>
          )}
        </div>
      )}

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
            Gemini 2.5 Flash structures your content into timeline, flashcards, and a quiz.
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
