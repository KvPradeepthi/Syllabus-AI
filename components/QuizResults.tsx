"use client";

import { useMemo, useState } from "react";
import { Badge, Button, Card } from "@/components/ui";
import {
  findReliableTopicForQuestion,
  formatDurationSeconds,
  isValidOptionIndex,
  type QuizAttemptRecord,
} from "@/lib/quiz-engine";
import type { QuizQuestion, TimelineItem } from "@/lib/types";

type ReviewFilter = "all" | "incorrect" | "unanswered";

export type QuizResultsProps = {
  attempt: QuizAttemptRecord;
  questions: readonly QuizQuestion[];
  timeline?: readonly TimelineItem[];
  onRetryAll: () => void;
  onRetryIncorrect: () => void;
  onRetryUnanswered: () => void;
  onRetryTopic: (topicOrder: number) => void;
  onNavigateToTimeline?: () => void;
  onNavigateToFlashcards?: () => void;
};

function getPerformanceMessage(accuracyPercent: number): string {
  if (accuracyPercent >= 90) return "Strong mastery across this set.";
  if (accuracyPercent >= 70) return "Solid grasp — review the missed concepts below.";
  if (accuracyPercent >= 50) return "Partial understanding — revisit weak topics and retry missed questions.";
  return "Good diagnostic baseline — review explanations and study the related topics.";
}

export function QuizResults({
  attempt,
  questions,
  timeline = [],
  onRetryAll,
  onRetryIncorrect,
  onRetryUnanswered,
  onRetryTopic,
  onNavigateToTimeline,
  onNavigateToFlashcards,
}: QuizResultsProps) {
  const [showReview, setShowReview] = useState(true);
  const [reviewFilter, setReviewFilter] = useState<ReviewFilter>("all");

  const durationLabel = formatDurationSeconds(attempt.durationSeconds);

  const reviewRows = useMemo(() => {
    return attempt.questionIndices
      .map((qIdx, pos) => {
        const question = questions[qIdx];
        if (!question) return null;
        const selected = attempt.answers[pos] ?? null;
        const optionCount = question.options.length;
        const isCorrect =
          selected !== null &&
          isValidOptionIndex(question.correctIndex, optionCount) &&
          selected === question.correctIndex;
        const status: "correct" | "incorrect" | "unanswered" =
          selected === null ? "unanswered" : isCorrect ? "correct" : "incorrect";

        const topic = findReliableTopicForQuestion(qIdx, timeline, questions);

        return {
          qIdx,
          pos,
          question,
          selected,
          status,
          topic,
        };
      })
      .filter((row): row is NonNullable<typeof row> => row !== null);
  }, [attempt.answers, attempt.questionIndices, questions, timeline]);

  const filteredRows = useMemo(() => {
    if (reviewFilter === "all") return reviewRows;
    return reviewRows.filter((row) => row.status === reviewFilter);
  }, [reviewFilter, reviewRows]);

  return (
    <div className="space-y-6">
      {/* Results Summary Card */}
      <Card variant="elevated" padding="lg" className="space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <Badge variant={attempt.accuracyPercent >= 70 ? "success" : "accent"}>
                {attempt.mode === "exam" ? "Exam completed" : "Practice completed"}
              </Badge>
              {durationLabel && <Badge variant="outline">Time: {durationLabel}</Badge>}
            </div>
            <h3 className="font-display text-2xl font-semibold text-paper">
              {attempt.score} / {attempt.total} correct ({attempt.accuracyPercent}%)
            </h3>
            <p className="text-sm text-paper-dim mt-1">
              {getPerformanceMessage(attempt.accuracyPercent)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-[var(--radius-md)] bg-ink border border-teal/40 px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">Correct</p>
            <p className="font-display text-xl font-semibold text-teal">{attempt.correctCount}</p>
          </div>
          <div className="rounded-[var(--radius-md)] bg-ink border border-coral/40 px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">
              Incorrect
            </p>
            <p className="font-display text-xl font-semibold text-coral">
              {attempt.incorrectCount}
            </p>
          </div>
          <div className="rounded-[var(--radius-md)] bg-ink border border-ink-line px-3 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">
              Unanswered
            </p>
            <p className="font-display text-xl font-semibold text-paper">
              {attempt.unansweredCount}
            </p>
          </div>
        </div>

        {/* Weak Topics */}
        {attempt.weakTopics.length > 0 && (
          <div className="pt-3 border-t border-ink-line/70 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
                Topics to revisit
              </p>
              <div className="flex flex-wrap gap-2">
                {onNavigateToTimeline && (
                  <Button variant="ghost" size="sm" onClick={onNavigateToTimeline}>
                    Open timeline →
                  </Button>
                )}
                {onNavigateToFlashcards && (
                  <Button variant="ghost" size="sm" onClick={onNavigateToFlashcards}>
                    Review flashcards →
                  </Button>
                )}
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              {attempt.weakTopics.map((wt) => (
                <div
                  key={wt.topicOrder}
                  className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-coral/40 bg-coral/10 px-3 py-1.5 text-xs"
                >
                  <span className="text-paper font-medium">{wt.topicTitle}</span>
                  <span className="font-mono text-coral">
                    {wt.missedCount}/{wt.totalCount} missed
                  </span>
                  <button
                    type="button"
                    onClick={() => onRetryTopic(wt.topicOrder)}
                    className="font-mono text-[11px] uppercase text-highlighter hover:underline cursor-pointer rounded-[var(--radius-sm)] px-1.5 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter"
                  >
                    Retry topic
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-ink-line/70">
          <Button variant="primary" size="sm" onClick={onRetryAll}>
            Retry quiz
          </Button>
          {attempt.incorrectCount > 0 && (
            <Button variant="secondary" size="sm" onClick={onRetryIncorrect}>
              Retry incorrect ({attempt.incorrectCount})
            </Button>
          )}
          {attempt.unansweredCount > 0 && (
            <Button variant="outline" size="sm" onClick={onRetryUnanswered}>
              Retry unanswered ({attempt.unansweredCount})
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={showReview}
            onClick={() => setShowReview((v) => !v)}
          >
            {showReview ? "Hide review" : "Review all questions"}
          </Button>
        </div>
      </Card>

      {/* Question Review List */}
      {showReview && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h4 className="font-display text-lg font-semibold text-paper">Question review</h4>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter reviewed questions">
              {(
                [
                  { id: "all", label: `All (${reviewRows.length})` },
                  { id: "incorrect", label: `Incorrect (${attempt.incorrectCount})` },
                  { id: "unanswered", label: `Unanswered (${attempt.unansweredCount})` },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={reviewFilter === item.id}
                  onClick={() => setReviewFilter(item.id)}
                  className={`min-h-9 sm:min-h-8 font-mono text-xs uppercase tracking-wide px-3.5 py-1 rounded-[var(--radius-pill)] border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter ${
                    reviewFilter === item.id
                      ? "bg-highlighter text-ink border-highlighter font-medium"
                      : "border-ink-line text-paper-dim hover:border-paper-dim hover:text-paper"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            {filteredRows.map(({ qIdx, pos, question, selected, status, topic }) => {
              const userAnswerText =
                selected !== null && question.options[selected] !== undefined
                  ? question.options[selected]
                  : "Unanswered";
              const correctAnswerText =
                isValidOptionIndex(question.correctIndex, question.options.length)
                  ? question.options[question.correctIndex]
                  : "Unavailable";

              return (
                <Card
                  key={`${qIdx}-${pos}`}
                  padding="md"
                  variant={
                    status === "correct"
                      ? "success"
                      : status === "incorrect"
                        ? "danger"
                        : "default"
                  }
                  className="space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="font-display text-base text-paper">
                      <span className="font-mono text-highlighter mr-2">{pos + 1}.</span>
                      {question.question}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <Badge
                        variant={
                          status === "correct"
                            ? "success"
                            : status === "incorrect"
                              ? "danger"
                              : "default"
                        }
                      >
                        {status === "correct"
                          ? "✓ Correct"
                          : status === "incorrect"
                            ? "✗ Incorrect"
                            : "Unanswered"}
                      </Badge>
                      {topic && <Badge variant="outline">{topic.topic}</Badge>}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
                    <div className="rounded-[var(--radius-sm)] bg-ink/70 border border-ink-line px-3 py-2">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-paper-dim block mb-0.5">
                        Your answer
                      </span>
                      <span className="text-paper">{userAnswerText}</span>
                    </div>
                    <div className="rounded-[var(--radius-sm)] bg-ink/70 border border-teal/40 px-3 py-2">
                      <span className="font-mono text-[10px] uppercase tracking-wider text-teal block mb-0.5">
                        Correct answer
                      </span>
                      <span className="text-paper">{correctAnswerText}</span>
                    </div>
                  </div>

                  {question.explanation && question.explanation.trim() && (
                    <p className="text-sm text-paper-dim leading-relaxed">
                      <span className="text-highlighter font-mono text-xs uppercase mr-1.5">
                        Why:
                      </span>
                      {question.explanation}
                    </p>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
