"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Badge,
  Button,
  Card,
  ConfirmationDialog,
  EmptyState,
  ProgressBar,
  Select,
} from "@/components/ui";
import { QuizHistoryPanel } from "@/components/QuizHistoryPanel";
import { QuizResults } from "@/components/QuizResults";
import {
  findReliableTopicForQuestion,
  formatDurationSeconds,
  getQuestionIndicesForTopic,
  isValidOptionIndex,
  scoreQuizAttempt,
  type QuizAttemptRecord,
  type QuizMode,
} from "@/lib/quiz-engine";
import { shuffleIndices } from "@/lib/spaced-repetition";
import { getQuizBookmarkRef } from "@/lib/workspace";
import type { QuizQuestion, TimelineItem } from "@/lib/types";

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"] as const;

export type QuizProps = {
  questions: QuizQuestion[];
  history?: QuizAttemptRecord[];
  timeline?: TimelineItem[];
  bookmarkedRefs?: readonly string[];
  initialQuestionIndex?: number | null;
  isActive?: boolean;
  onSubmitAttempt?: (attempt: QuizAttemptRecord) => void;
  onSubmit?: (score: number, total: number) => void;
  onToggleBookmark?: (input: {
    targetType: "quiz";
    targetRef: string;
    title: string;
    subtitle?: string;
    fallbackIndex?: number;
  }) => void;
  onNavigateToTimeline?: () => void;
  onNavigateToFlashcards?: () => void;
};

export default function Quiz({
  questions,
  history = [],
  timeline = [],
  bookmarkedRefs = [],
  initialQuestionIndex = null,
  isActive = true,
  onSubmitAttempt,
  onSubmit,
  onToggleBookmark,
  onNavigateToTimeline,
  onNavigateToFlashcards,
}: QuizProps) {
  const safeQuestions = useMemo(
    () => (Array.isArray(questions) ? questions : []),
    [questions]
  );

  const allIndices = useMemo(
    () => safeQuestions.map((_, i) => i),
    [safeQuestions]
  );

  const [mode, setMode] = useState<QuizMode>("practice");
  const [selectedTopicOrder, setSelectedTopicOrder] = useState<string>("all");
  const [activeIndices, setActiveIndices] = useState<number[]>(allIndices);
  const [shuffled, setShuffled] = useState(false);
  const [currentPos, setCurrentPos] = useState(() =>
    initialQuestionIndex !== null &&
    initialQuestionIndex >= 0 &&
    initialQuestionIndex < allIndices.length
      ? initialQuestionIndex
      : 0
  );
  const [answers, setAnswers] = useState<(number | null)[]>(() =>
    Array(allIndices.length).fill(null)
  );
  const [flaggedIndices, setFlaggedIndices] = useState<Set<number>>(new Set());
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [submittedAttempt, setSubmittedAttempt] = useState<QuizAttemptRecord | null>(null);
  const [examConfirmOpen, setExamConfirmOpen] = useState(false);
  const submittingRef = useRef(false);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const topicOptions = useMemo(() => {
    const opts: Array<{ value: string; label: string }> = [
      { value: "all", label: `All questions (${safeQuestions.length})` },
    ];
    for (const topic of timeline) {
      const matched = getQuestionIndicesForTopic(topic, safeQuestions);
      if (matched.length > 0) {
        opts.push({
          value: String(topic.order),
          label: `${topic.topic} (${matched.length})`,
        });
      }
    }
    return opts;
  }, [safeQuestions, timeline]);

  // Measure elapsed time only while an active attempt is in progress and Quiz tab is visible
  useEffect(() => {
    if (
      !isActive ||
      safeQuestions.length === 0 ||
      submittedAttempt !== null ||
      activeIndices.length === 0
    ) {
      return;
    }
    const timer = setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => clearInterval(timer);
  }, [activeIndices.length, isActive, safeQuestions.length, submittedAttempt]);

  function startSession(nextIndices: number[], isShuffled = false) {
    submittingRef.current = false;
    setActiveIndices(nextIndices);
    setShuffled(isShuffled);
    setCurrentPos(0);
    setAnswers(Array(nextIndices.length).fill(null));
    setFlaggedIndices(new Set());
    setElapsedSeconds(0);
    setSubmittedAttempt(null);
    setExamConfirmOpen(false);
  }

  function handleTopicFilterChange(topicValue: string) {
    setSelectedTopicOrder(topicValue);
    if (topicValue === "all") {
      startSession(allIndices, false);
      return;
    }
    const orderNum = Number(topicValue);
    const topic = timeline.find((t) => t.order === orderNum);
    if (!topic) {
      startSession(allIndices, false);
      return;
    }
    const matched = getQuestionIndicesForTopic(topic, safeQuestions);
    startSession(matched.length > 0 ? matched : allIndices, false);
  }

  function handleShuffle() {
    const nextOrder = shuffleIndices(activeIndices);
    startSession(nextOrder, true);
  }

  function handleSelectOption(optIndex: number) {
    if (submittedAttempt) return;
    setAnswers((prev) => {
      const next = prev.slice();
      next[currentPos] = optIndex;
      return next;
    });
  }

  function handleToggleFlag(qIdx: number) {
    if (submittedAttempt) return;
    setFlaggedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(qIdx)) {
        next.delete(qIdx);
      } else {
        next.add(qIdx);
      }
      return next;
    });
  }

  function finalizeSubmission() {
    if (submittedAttempt || submittingRef.current || activeIndices.length === 0) return;
    submittingRef.current = true;
    const attempt = scoreQuizAttempt({
      questions: safeQuestions,
      questionIndices: activeIndices,
      answers,
      mode,
      timeline,
      durationSeconds: elapsedSeconds,
      shuffled,
    });
    setSubmittedAttempt(attempt);
    setExamConfirmOpen(false);
    onSubmitAttempt?.(attempt);
    onSubmit?.(attempt.score, attempt.total);
  }

  function handleRetryIncorrect() {
    if (!submittedAttempt) return;
    const missedIndices = submittedAttempt.questionIndices.filter((qIdx, pos) => {
      const q = safeQuestions[qIdx];
      const ans = submittedAttempt.answers[pos];
      if (!q || ans === null) return false;
      return !isValidOptionIndex(q.correctIndex, q.options.length) || ans !== q.correctIndex;
    });
    if (missedIndices.length > 0) {
      startSession(missedIndices, false);
    }
  }

  function handleRetryUnanswered() {
    if (!submittedAttempt) return;
    const unansweredIndices = submittedAttempt.questionIndices.filter(
      (_, pos) => submittedAttempt.answers[pos] === null
    );
    if (unansweredIndices.length > 0) {
      startSession(unansweredIndices, false);
    }
  }

  function handleRetryTopic(topicOrder: number) {
    const topic = timeline.find((t) => t.order === topicOrder);
    if (!topic) return;
    const matched = getQuestionIndicesForTopic(topic, safeQuestions);
    if (matched.length > 0) {
      setSelectedTopicOrder(String(topicOrder));
      startSession(matched, false);
    }
  }

  if (safeQuestions.length === 0) {
    return (
      <EmptyState
        title="No quiz questions available"
        description="This study suite does not contain any quiz questions."
      />
    );
  }

  const answeredCount = answers.filter((a) => a !== null).length;
  const unansweredCount = Math.max(0, activeIndices.length - answeredCount);
  const flaggedCount = activeIndices.filter((qIdx) => flaggedIndices.has(qIdx)).length;

  const safePos = activeIndices.length > 0 ? Math.min(currentPos, activeIndices.length - 1) : 0;
  const activeQuestionIndex = activeIndices[safePos] ?? 0;
  const activeQuestion = safeQuestions[activeQuestionIndex];
  const selectedOption = answers[safePos] ?? null;
  const isFlagged = flaggedIndices.has(activeQuestionIndex);
  const activeTopic = findReliableTopicForQuestion(
    activeQuestionIndex,
    timeline,
    safeQuestions
  );
  const activeQuestionRef = activeQuestion ? getQuizBookmarkRef(activeQuestion) : null;
  const isQuestionBookmarked = activeQuestionRef
    ? bookmarkedRefs.includes(activeQuestionRef)
    : false;

  const practiceRevealed = mode === "practice" && selectedOption !== null;
  const activeOptions =
    activeQuestion && Array.isArray(activeQuestion.options) ? activeQuestion.options : [];
  const activeCorrectIndexValid = activeQuestion
    ? isValidOptionIndex(activeQuestion.correctIndex, activeOptions.length)
    : false;
  const practiceIsCorrect =
    practiceRevealed &&
    activeCorrectIndexValid &&
    selectedOption === activeQuestion.correctIndex;

  return (
    <div className="space-y-6">
      {/* Header & Session Controls */}
      <Card padding="md" className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-semibold text-paper">Quiz</h2>
            <p className="text-xs text-paper-dim mt-0.5">
              {mode === "practice"
                ? "Practice mode: immediate answer feedback before submission."
                : "Exam mode: answers and explanations remain hidden until final submission."}
            </p>
          </div>

          {!submittedAttempt && (
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                Time: {formatDurationSeconds(elapsedSeconds) ?? "0s"}
              </Badge>
              <Button
                variant="outline"
                size="sm"
                onClick={handleShuffle}
                disabled={activeIndices.length < 2}
              >
                Shuffle
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => startSession(activeIndices, shuffled)}
              >
                Reset session
              </Button>
            </div>
          )}
        </div>

        {/* Mode Switcher + Topic Filter */}
        {!submittedAttempt && (
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pt-2 border-t border-ink-line/60">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quiz mode">
              {(
                [
                  { id: "practice", label: "Practice mode" },
                  { id: "exam", label: "Exam mode" },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={mode === item.id}
                  onClick={() => setMode(item.id)}
                  className={`min-h-9 sm:min-h-8 font-mono text-xs uppercase tracking-wide px-3.5 py-1.5 rounded-[var(--radius-pill)] border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter ${
                    mode === item.id
                      ? "bg-highlighter text-ink border-highlighter font-medium"
                      : "border-ink-line text-paper-dim hover:border-paper-dim hover:text-paper"
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {topicOptions.length > 1 && (
              <div className="md:w-64">
                <Select
                  aria-label="Filter quiz by topic"
                  value={selectedTopicOrder}
                  onChange={(e) => handleTopicFilterChange(e.target.value)}
                  options={topicOptions}
                />
              </div>
            )}
          </div>
        )}

        {!submittedAttempt && (
          <ProgressBar
            label={`Question ${safePos + 1} of ${activeIndices.length} · ${answeredCount} answered${
              flaggedCount > 0 ? ` · ${flaggedCount} flagged` : ""
            }`}
            value={answeredCount}
            max={Math.max(1, activeIndices.length)}
            showValue
          />
        )}
      </Card>

      {/* Active Question OR Results Screen */}
      {submittedAttempt ? (
        <QuizResults
          attempt={submittedAttempt}
          questions={safeQuestions}
          timeline={timeline}
          onRetryAll={() => startSession(activeIndices, false)}
          onRetryIncorrect={handleRetryIncorrect}
          onRetryUnanswered={handleRetryUnanswered}
          onRetryTopic={handleRetryTopic}
          onNavigateToTimeline={onNavigateToTimeline}
          onNavigateToFlashcards={onNavigateToFlashcards}
        />
      ) : (
        activeQuestion && (
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 items-start">
            {/* Single Question Card */}
            <Card padding="lg" className="lg:col-span-2 space-y-5">
              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 min-w-0 flex-1">
                  <Badge variant="accent">
                    Question {safePos + 1} / {activeIndices.length}
                  </Badge>
                  {isFlagged && <Badge variant="danger">Flagged for review</Badge>}
                  {activeTopic && (
                    <Badge variant="outline" wrap>
                      {activeTopic.topic}
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  {onToggleBookmark && activeQuestionRef && (
                    <Button
                      variant={isQuestionBookmarked ? "secondary" : "ghost"}
                      size="sm"
                      aria-pressed={isQuestionBookmarked}
                      onClick={() =>
                        onToggleBookmark({
                          targetType: "quiz",
                          targetRef: activeQuestionRef,
                          title: activeQuestion.question,
                          subtitle: activeTopic ? activeTopic.topic : undefined,
                          fallbackIndex: activeQuestionIndex,
                        })
                      }
                    >
                      {isQuestionBookmarked ? "Bookmarked ★" : "Bookmark"}
                    </Button>
                  )}
                  <Button
                    variant={isFlagged ? "danger" : "outline"}
                    size="sm"
                    aria-pressed={isFlagged}
                    onClick={() => handleToggleFlag(activeQuestionIndex)}
                  >
                    {isFlagged ? "Unmark review" : "Mark for review"}
                  </Button>
                </div>
              </div>

              <h3 className="font-display text-lg sm:text-xl font-medium text-paper leading-snug">
                {activeQuestion.question}
              </h3>

              <div
                role="radiogroup"
                aria-label={`Options for question ${safePos + 1}`}
                className="grid gap-2.5"
              >
                {activeOptions.map((opt, oi) => {
                  const isSelected = selectedOption === oi;
                  const isCorrectOption =
                    activeCorrectIndexValid && activeQuestion.correctIndex === oi;
                  const letter = OPTION_LETTERS[oi] ?? String(oi + 1);

                  let stateClasses = "border-ink-line hover:border-paper-dim bg-ink/40";
                  if (practiceRevealed) {
                    if (isCorrectOption) {
                      stateClasses = "border-teal bg-teal/15";
                    } else if (isSelected && !isCorrectOption) {
                      stateClasses = "border-coral bg-coral/15";
                    }
                  } else if (isSelected) {
                    stateClasses = "border-highlighter bg-highlighter/15";
                  }

                  const optionNoteId = `quiz-opt-status-${safePos}-${oi}`;
                  const optionNote = practiceRevealed
                    ? isCorrectOption
                      ? "Correct answer"
                      : isSelected
                        ? "Selected, incorrect"
                        : null
                    : null;

                  return (
                    <button
                      key={oi}
                      ref={(el) => {
                        optionRefs.current[oi] = el;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      aria-label={opt}
                      aria-describedby={optionNote ? optionNoteId : undefined}
                      onClick={() => handleSelectOption(oi)}
                      onKeyDown={(e) => {
                        if (activeOptions.length <= 1) return;
                        if (e.key === "ArrowDown" || e.key === "ArrowRight") {
                          e.preventDefault();
                          optionRefs.current[(oi + 1) % activeOptions.length]?.focus();
                        } else if (e.key === "ArrowUp" || e.key === "ArrowLeft") {
                          e.preventDefault();
                          optionRefs.current[(oi - 1 + activeOptions.length) % activeOptions.length]?.focus();
                        }
                      }}
                      className={`w-full text-left rounded-[var(--radius-md)] border px-4 py-3 text-sm text-paper transition-colors flex items-start gap-3 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter ${stateClasses}`}
                    >
                      <span
                        aria-hidden="true"
                        className="font-mono text-xs text-paper-dim mt-0.5 shrink-0"
                      >
                        {letter}.
                      </span>
                      <span className="flex-1">{opt}</span>
                      {optionNote && (
                        <span id={optionNoteId} className="sr-only">
                          {optionNote}
                        </span>
                      )}
                      {practiceRevealed && isCorrectOption && (
                        <span aria-hidden="true" className="font-mono text-xs text-teal shrink-0">
                          ✓
                        </span>
                      )}
                      {practiceRevealed && isSelected && !isCorrectOption && (
                        <span aria-hidden="true" className="font-mono text-xs text-coral shrink-0">
                          ✗
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {/* Practice Mode Immediate Feedback */}
              {practiceRevealed && (
                <div
                  role="status"
                  className={`rounded-[var(--radius-md)] border p-4 space-y-1.5 text-sm ${
                    practiceIsCorrect
                      ? "border-teal/40 bg-teal/10"
                      : "border-coral/40 bg-coral/10"
                  }`}
                >
                  <p className="font-mono text-xs uppercase tracking-wide font-semibold">
                    {practiceIsCorrect ? (
                      <span className="text-teal">✓ Correct</span>
                    ) : (
                      <span className="text-coral">
                        ✗ Incorrect
                        {activeCorrectIndexValid
                          ? ` — Correct answer: ${activeOptions[activeQuestion.correctIndex]}`
                          : ""}
                      </span>
                    )}
                  </p>
                  {activeQuestion.explanation && activeQuestion.explanation.trim() && (
                    <p className="text-paper-dim leading-relaxed">
                      {activeQuestion.explanation}
                    </p>
                  )}
                </div>
              )}

              {/* Previous / Next & Submit */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-ink-line/60">
                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setCurrentPos((p) => Math.max(0, p - 1))}
                    disabled={safePos === 0}
                  >
                    ← Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() =>
                      setCurrentPos((p) => Math.min(activeIndices.length - 1, p + 1))
                    }
                    disabled={safePos >= activeIndices.length - 1}
                  >
                    Next →
                  </Button>
                </div>

                {mode === "practice" ? (
                  <Button variant="primary" size="md" onClick={finalizeSubmission}>
                    Submit quiz
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    size="md"
                    onClick={() => setExamConfirmOpen(true)}
                  >
                    Submit exam
                  </Button>
                )}
              </div>
            </Card>

            {/* Question Navigation Panel */}
            <Card padding="md" className="space-y-4">
              <div className="space-y-1">
                <h3 className="font-display text-sm font-semibold text-paper">
                  Question navigator
                </h3>
                <p className="text-xs text-paper-dim">
                  Jump freely between questions before submitting.
                </p>
              </div>

              <div
                className="grid grid-cols-5 gap-2"
                role="navigation"
                aria-label="Question navigation"
              >
                {activeIndices.map((qIdx, pos) => {
                  const isCurrent = pos === safePos;
                  const isAnswered = answers[pos] !== null;
                  const qFlagged = flaggedIndices.has(qIdx);

                  const statusLabel = [
                    `Question ${pos + 1}`,
                    isAnswered ? "answered" : "unanswered",
                    qFlagged ? "flagged for review" : "",
                    isCurrent ? "current" : "",
                  ]
                    .filter(Boolean)
                    .join(", ");

                  return (
                    <button
                      key={`${qIdx}-${pos}`}
                      type="button"
                      aria-label={statusLabel}
                      aria-current={isCurrent ? "step" : undefined}
                      onClick={() => setCurrentPos(pos)}
                      className={`relative min-h-10 sm:min-h-9 h-10 sm:h-9 rounded-[var(--radius-sm)] border font-mono text-xs transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter ${
                        isCurrent
                          ? "border-highlighter bg-highlighter text-ink font-semibold"
                          : isAnswered
                            ? "border-teal/50 bg-teal/15 text-teal"
                            : "border-ink-line bg-ink text-paper-dim hover:border-paper-dim hover:text-paper"
                      }`}
                    >
                      {pos + 1}
                      {qFlagged && (
                        <span
                          aria-hidden="true"
                          className="absolute -top-1 -right-1 h-2.5 w-2.5 rounded-full bg-coral border border-ink"
                        />
                      )}
                    </button>
                  );
                })}
              </div>

              <div className="space-y-1.5 pt-2 border-t border-ink-line/60 font-mono text-[11px] text-paper-dim">
                <div className="flex items-center justify-between">
                  <span>Answered</span>
                  <span className="text-teal">{answeredCount}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Unanswered</span>
                  <span className="text-paper">{unansweredCount}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Flagged for review</span>
                  <span className="text-coral">{flaggedCount}</span>
                </div>
              </div>
            </Card>
          </div>
        )
      )}

      {/* Exam Mode Confirmation Dialog */}
      <ConfirmationDialog
        open={examConfirmOpen}
        title="Submit exam?"
        description={`You have answered ${answeredCount} of ${activeIndices.length} questions (${unansweredCount} unanswered, ${flaggedCount} flagged for review). Submit now to grade your exam?`}
        confirmLabel="Confirm submission"
        cancelLabel="Review questions"
        onCancel={() => setExamConfirmOpen(false)}
        onConfirm={finalizeSubmission}
      />

      {/* Quiz History & Analytics */}
      <QuizHistoryPanel history={history} onRetryTopic={handleRetryTopic} />
    </div>
  );
}
