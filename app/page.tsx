"use client";

import { useState } from "react";
import UploadZone from "@/components/UploadZone";
import Timeline from "@/components/Timeline";
import Flashcards from "@/components/Flashcards";
import Quiz from "@/components/Quiz";
import { StudySuite } from "@/lib/types";

type Tab = "timeline" | "flashcards" | "quiz";

export default function Home() {
  const [suite, setSuite] = useState<StudySuite | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("timeline");

  const [timelineDone, setTimelineDone] = useState(true);
  const [flashcardsDone, setFlashcardsDone] = useState(false);
  const [quizDone, setQuizDone] = useState(false);

  async function generate(formData: FormData) {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/generate", { method: "POST", body: formData });
      let data: any = null;
      try {
        data = await res.json();
      } catch {
        // Handle non-JSON response from proxy or network
      }
      if (!res.ok) {
        throw new Error(data?.error || `Request failed (${res.status}): ${res.statusText}`);
      }
      if (!data) throw new Error("Received an empty response from server.");
      setSuite(data);
      setTab("timeline");
      setTimelineDone(true);
      setFlashcardsDone(false);
      setQuizDone(false);
    } catch (e: any) {
      const msg =
        e?.message === "Failed to fetch"
          ? "Network error or request timed out. If you uploaded a large file, try a smaller document or paste text directly."
          : e?.message || "Something went wrong.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  }

  function handleFile(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    generate(fd);
  }

  function handleText(text: string) {
    const fd = new FormData();
    fd.append("text", text);
    generate(fd);
  }

  function changeTab(t: Tab) {
    setTab(t);
    if (t === "timeline") setTimelineDone(true);
    if (t === "flashcards") setFlashcardsDone(true);
  }

  const progressCount = (timelineDone ? 1 : 0) + (flashcardsDone ? 1 : 0) + (quizDone ? 1 : 0);
  const progressPercent = Math.round((progressCount / 3) * 100);

  return (
    <main className="flex-1 flex flex-col">
      {!suite ? (
        <div className="flex-1 flex items-center justify-center px-6 py-16">
          <UploadZone
            onSubmitFile={handleFile}
            onSubmitText={handleText}
            loading={loading}
            error={error}
            onClearError={() => setError(null)}
          />
        </div>
      ) : (
        <div className="max-w-3xl mx-auto w-full px-6 py-10 flex-1">
          <div className="flex items-center justify-between mb-8">
            <div>
              <p className="font-mono text-xs tracking-widest text-highlighter uppercase mb-1">
                SyllabusAI
              </p>
              <h1 className="font-display text-2xl font-semibold text-paper">{suite.subject}</h1>
            </div>
            <button
              onClick={() => {
                setSuite(null);
                setTimelineDone(true);
                setFlashcardsDone(false);
                setQuizDone(false);
              }}
              className="font-mono text-xs uppercase tracking-wide text-paper-dim hover:text-paper border border-ink-line rounded-full px-3 py-1.5 transition-colors"
            >
              New upload
            </button>
          </div>

          <div className="mb-6 bg-ink-raised border border-ink-line rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="font-mono text-xs uppercase tracking-wider text-paper-dim">Study Progress</span>
              <span className="font-mono text-xs text-highlighter font-semibold">
                {progressCount}/3 sections complete
              </span>
            </div>
            <div className="w-full sm:w-48 h-1.5 bg-ink-line rounded-full overflow-hidden">
              <div
                className="h-full bg-highlighter transition-all duration-500 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>
          </div>

          <div className="flex w-full mb-8 border-b border-ink-line">
            {(["timeline", "flashcards", "quiz"] as Tab[]).map((t) => (
              <button
                key={t}
                onClick={() => changeTab(t)}
                className={`flex-1 py-3 text-center font-mono text-xs uppercase tracking-wide border-b-2 -mb-px transition-colors ${
                  tab === t
                    ? "border-highlighter text-highlighter"
                    : "border-transparent text-paper-dim hover:text-paper"
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          {tab === "timeline" && <Timeline items={suite.timeline} />}
          {tab === "flashcards" && <Flashcards cards={suite.flashcards} />}
          {tab === "quiz" && <Quiz questions={suite.quiz} onSubmit={() => setQuizDone(true)} />}
        </div>
      )}
      <footer className="w-full text-center py-6 text-[11px] font-mono text-paper-dim border-t border-ink-line/40 mt-auto shrink-0">
        <p className="mb-1">Created by <span className="text-paper font-semibold">Veera Pradeepthi Kamichetty</span></p>
        <p>Powered by <span className="text-highlighter">Google Gemini 3.8 Flash</span></p>
      </footer>
    </main>
  );
}
