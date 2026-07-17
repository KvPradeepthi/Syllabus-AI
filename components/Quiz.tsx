"use client";

import { useState } from "react";
import { QuizQuestion } from "@/lib/types";

export default function Quiz({ questions, onSubmit }: { questions: QuizQuestion[]; onSubmit?: () => void }) {
  const [answers, setAnswers] = useState<(number | null)[]>(Array(questions?.length || 0).fill(null));
  const [submitted, setSubmitted] = useState(false);

  if (!questions || questions.length === 0) {
    return (
      <div className="rounded-xl border border-ink-line p-8 text-center text-paper-dim">
        <p className="font-mono text-sm">No quiz questions available.</p>
      </div>
    );
  }

  function select(qIndex: number, optIndex: number) {
    if (submitted) return;
    setAnswers((prev) => {
      const next = [...prev];
      next[qIndex] = optIndex;
      return next;
    });
  }

  const score = answers.reduce<number>(
    (sum, a, i) => sum + (a !== null && a === questions[i].correctIndex ? 1 : 0),
    0
  );
  const allAnswered = answers.every((a) => a !== null);

  return (
    <div>
      <div className="flex items-baseline justify-between mb-6">
        <h2 className="font-display text-2xl font-semibold text-paper">Quiz</h2>
        {submitted && (
          <span className="font-mono text-sm text-highlighter">
            {score} / {questions.length} correct
          </span>
        )}
      </div>

      <div className="space-y-6">
        {questions.map((q, qi) => {
          const selected = answers[qi];
          return (
            <div key={qi} className="rounded-xl bg-ink-raised border border-ink-line p-5">
              <p className="font-display text-base text-paper mb-4">
                <span className="font-mono text-highlighter mr-2">{qi + 1}.</span>
                {q.question}
              </p>
              <div className="grid gap-2">
                {q.options.map((opt, oi) => {
                  const isSelected = selected === oi;
                  const isCorrect = q.correctIndex === oi;
                  let stateClasses = "border-ink-line hover:border-paper-dim";
                  if (submitted) {
                    if (isCorrect) stateClasses = "border-teal bg-teal/10";
                    else if (isSelected && !isCorrect) stateClasses = "border-coral bg-coral/10";
                  } else if (isSelected) {
                    stateClasses = "border-highlighter bg-highlighter/10";
                  }
                  return (
                    <button
                      key={oi}
                      onClick={() => select(qi, oi)}
                      disabled={submitted}
                      className={`text-left rounded-lg border px-4 py-2.5 text-sm text-paper transition-colors ${stateClasses}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
              {submitted && (
                <p className="mt-3 text-sm text-paper-dim leading-relaxed">
                  <span className="text-highlighter font-mono text-xs uppercase mr-1">Why:</span>
                  {q.explanation}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {!submitted ? (
        <button
          onClick={() => {
            setSubmitted(true);
            onSubmit?.();
          }}
          disabled={!allAnswered}
          className="mt-6 w-full rounded-xl bg-highlighter text-ink font-medium py-3 disabled:opacity-40 transition-opacity hover:opacity-90"
        >
          {allAnswered ? "Submit quiz" : `Answer all ${questions.length} questions`}
        </button>
      ) : (
        <button
          onClick={() => {
            setAnswers(Array(questions.length).fill(null));
            setSubmitted(false);
          }}
          className="mt-6 w-full rounded-xl border border-ink-line text-paper font-medium py-3 hover:border-paper-dim transition-colors"
        >
          Retake quiz
        </button>
      )}
    </div>
  );
}
