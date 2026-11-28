"use client";

import { useRef, useState } from "react";
import { Badge, Button, Card, EmptyState, ProgressBar } from "@/components/ui";
import type {
  ActivityCalendarSummary,
  PlanComparisonRow,
  QuizTrendPoint,
  StudyAnalyticsSummary,
  WeakTopicAnalysisItem,
  WeakTopicCoverage,
} from "@/lib/analytics";
import type { StudyTab } from "@/lib/storage";

export function QuizTrendChart({ points }: { points: readonly QuizTrendPoint[] }) {
  if (points.length < 2) {
    return (
      <Card padding="md" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-display text-base font-semibold text-paper">Quiz score trend</h3>
          <Badge variant="outline">
            {points.length === 1 ? "1 attempt" : "No attempts"}
          </Badge>
        </div>
        <p className="text-sm text-paper-dim leading-relaxed">
          {points.length === 1
            ? `One quiz attempt recorded (${points[0].accuracyPercent}%). Complete at least 2 quiz attempts to view an accuracy trend.`
            : "Complete at least 2 quiz attempts to view your accuracy trend over time."}
        </p>
      </Card>
    );
  }

  const width = 480;
  const height = 160;
  const padX = 28;
  const padY = 20;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const coords = points.map((pt, idx) => {
    const x = padX + (idx / Math.max(1, points.length - 1)) * plotW;
    const y = padY + ((100 - pt.accuracyPercent) / 100) * plotH;
    return { x, y, pt };
  });

  const polylinePoints = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const firstPt = points[0];
  const lastPt = points[points.length - 1];
  const delta = lastPt.accuracyPercent - firstPt.accuracyPercent;

  return (
    <Card padding="md" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-paper">Quiz score trend</h3>
          <p className="text-xs text-paper-dim">
            Chronological accuracy across {points.length} attempts (0%–100% scale)
          </p>
        </div>
        <Badge variant={delta > 0 ? "success" : delta < 0 ? "danger" : "default"}>
          {delta > 0 ? `+${delta}%` : `${delta}%`} overall
        </Badge>
      </div>

      <div className="w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={`Quiz accuracy trend from ${firstPt.accuracyPercent}% to ${lastPt.accuracyPercent}% across ${points.length} attempts`}
          className="w-full h-40 overflow-visible"
        >
          {[0, 50, 100].map((tick) => {
            const y = padY + ((100 - tick) / 100) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={padX}
                  x2={width - padX}
                  y1={y}
                  y2={y}
                  stroke="var(--ink-line)"
                  strokeDasharray="3 3"
                  strokeWidth="1"
                />
                <text
                  x={padX - 6}
                  y={y + 4}
                  textAnchor="end"
                  fill="var(--paper-dim)"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {tick}%
                </text>
              </g>
            );
          })}

          <polyline
            fill="none"
            stroke="var(--highlighter)"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polylinePoints}
          />

          {coords.map(({ x, y, pt }) => (
            <g key={pt.attemptId}>
              <circle
                cx={x}
                cy={y}
                r="4.5"
                fill="var(--ink)"
                stroke="var(--highlighter)"
                strokeWidth="2.5"
              />
              <text
                x={x}
                y={y - 10}
                textAnchor="middle"
                fill="var(--paper)"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {pt.accuracyPercent}%
              </text>
            </g>
          ))}
        </svg>
      </div>

      <div className="flex items-center justify-between text-[11px] font-mono text-paper-dim">
        <span>First: {firstPt.dateLabel}</span>
        <span>Latest: {lastPt.dateLabel}</span>
      </div>
    </Card>
  );
}

export function FlashcardMasteryChart({ analytics }: { analytics: StudyAnalyticsSummary }) {
  if (analytics.totalFlashcards === 0) {
    return (
      <Card padding="md" className="space-y-2">
        <h3 className="font-display text-base font-semibold text-paper">
          Flashcard mastery distribution
        </h3>
        <p className="text-sm text-paper-dim">No flashcards in this scope yet.</p>
      </Card>
    );
  }

  const total = analytics.totalFlashcards;
  const masteredPct = Math.round((analytics.masteredFlashcards / total) * 100);
  const learningPct = Math.round((analytics.learningFlashcards / total) * 100);
  const newPct = Math.max(0, 100 - masteredPct - learningPct);

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-paper">
            Flashcard mastery distribution
          </h3>
          <p className="text-xs text-paper-dim">
            {analytics.reviewedFlashcards} of {total} cards reviewed · {analytics.dueFlashcards} due now
          </p>
        </div>
        <Badge variant="success">{masteredPct}% mastered</Badge>
      </div>

      <div
        role="img"
        aria-label={`Flashcards: ${analytics.masteredFlashcards} mastered, ${analytics.learningFlashcards} learning, ${analytics.newFlashcards} unreviewed`}
        className="w-full h-3.5 rounded-[var(--radius-pill)] bg-ink border border-ink-line overflow-hidden flex"
      >
        {masteredPct > 0 && (
          <div className="h-full bg-teal transition-all" style={{ width: `${masteredPct}%` }} />
        )}
        {learningPct > 0 && (
          <div
            className="h-full bg-highlighter transition-all"
            style={{ width: `${learningPct}%` }}
          />
        )}
        {newPct > 0 && (
          <div className="h-full bg-ink-line transition-all" style={{ width: `${newPct}%` }} />
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 font-mono text-xs">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-teal shrink-0" aria-hidden="true" />
          <span className="text-paper-dim">
            Mastered: <strong className="text-paper">{analytics.masteredFlashcards}</strong>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-highlighter shrink-0" aria-hidden="true" />
          <span className="text-paper-dim">
            Learning: <strong className="text-paper">{analytics.learningFlashcards}</strong>
          </span>
        </div>
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-ink-line shrink-0" aria-hidden="true" />
          <span className="text-paper-dim">
            New: <strong className="text-paper">{analytics.newFlashcards}</strong>
          </span>
        </div>
      </div>
    </Card>
  );
}

export function PlanComparisonChart({
  rows,
  onOpenPlan,
}: {
  rows: readonly PlanComparisonRow[];
  onOpenPlan: (planId: string, tab: StudyTab) => void;
}) {
  if (rows.length === 0) return null;

  return (
    <Card padding="md" className="space-y-4">
      <div>
        <h3 className="font-display text-base font-semibold text-paper">
          Study plan progress comparison
        </h3>
        <p className="text-xs text-paper-dim">
          Topic completion, flashcard mastery, and latest quiz accuracy per plan
        </p>
      </div>

      <div className="space-y-3.5">
        {rows.map((row) => (
          <div
            key={row.planId}
            className="rounded-[var(--radius-md)] bg-ink border border-ink-line p-3 space-y-2"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onOpenPlan(row.planId, "timeline")}
                className="font-display text-sm font-medium text-paper hover:text-highlighter transition-colors text-left cursor-pointer min-h-8 py-1 inline-flex items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter rounded-[var(--radius-sm)]"
              >
                {row.subject}
              </button>
              <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-paper-dim">
                <span>
                  Topics: {row.completedTopics}/{row.totalTopics}
                </span>
                <span>
                  Cards: {row.masteredFlashcards}/{row.totalFlashcards}
                </span>
                {row.latestQuizAccuracy !== null && (
                  <Badge variant="outline" size="sm">
                    Quiz: {row.latestQuizAccuracy}%
                  </Badge>
                )}
              </div>
            </div>
            <ProgressBar
              label="Topic completion"
              value={row.completedTopics}
              max={Math.max(1, row.totalTopics)}
              showValue
              variant={row.topicCompletionPercent === 100 && row.totalTopics > 0 ? "success" : "accent"}
            />
          </div>
        ))}
      </div>
    </Card>
  );
}

export function ActivityCalendar({ calendar }: { calendar: ActivityCalendarSummary }) {
  const [focusedIndex, setFocusedIndex] = useState(() => Math.max(0, calendar.days.length - 1));
  const cellRefs = useRef<Array<HTMLDivElement | null>>([]);
  const activeFocusedIndex = Math.min(focusedIndex, Math.max(0, calendar.days.length - 1));

  function moveFocus(nextIndex: number) {
    if (calendar.days.length === 0) return;
    const clamped = Math.max(0, Math.min(calendar.days.length - 1, nextIndex));
    setFocusedIndex(clamped);
    cellRefs.current[clamped]?.focus();
  }

  return (
    <Card padding="md" className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="font-display text-base font-semibold text-paper">
            Study activity calendar (last {calendar.days.length} days)
          </h3>
          <p className="text-xs text-paper-dim">
            Recorded from completed topics, flashcard reviews, and quiz attempts.
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-xs">
          <Badge variant="outline">{calendar.totalEvents} events</Badge>
          <Badge variant="outline">{calendar.activeDays} active days</Badge>
        </div>
      </div>

      {calendar.totalEvents === 0 ? (
        <EmptyState
          title="No recorded study activity yet"
          description="Complete a timeline topic, review a flashcard, or submit a quiz to start recording your daily study activity."
        />
      ) : (
        <div className="space-y-3">
          <div
            className="grid grid-cols-7 gap-1.5 sm:gap-2"
            role="grid"
            aria-label="28-day study activity heatmap"
          >
            {calendar.days.map((day, idx) => {
              const intensityClass =
                day.total === 0
                  ? "bg-ink border-ink-line/70 text-paper-dim/80"
                  : day.total <= 2
                    ? "bg-highlighter/20 border-highlighter/40 text-paper"
                    : day.total <= 5
                      ? "bg-highlighter/45 border-highlighter/70 text-paper"
                      : "bg-teal/40 border-teal text-paper font-semibold";

              return (
                <div
                  key={day.dateKey}
                  ref={(el) => {
                    cellRefs.current[idx] = el;
                  }}
                  role="gridcell"
                  tabIndex={idx === activeFocusedIndex ? 0 : -1}
                  aria-label={`${day.label}: ${day.total} events (${day.topicsCompleted} topics, ${day.flashcardsReviewed} flashcards, ${day.quizzesCompleted} quizzes)`}
                  title={`${day.label}: ${day.total} events`}
                  onFocus={() => setFocusedIndex(idx)}
                  onKeyDown={(e) => {
                    if (e.key === "ArrowRight") {
                      e.preventDefault();
                      moveFocus(idx + 1);
                    } else if (e.key === "ArrowLeft") {
                      e.preventDefault();
                      moveFocus(idx - 1);
                    } else if (e.key === "ArrowDown") {
                      e.preventDefault();
                      moveFocus(idx + 7);
                    } else if (e.key === "ArrowUp") {
                      e.preventDefault();
                      moveFocus(idx - 7);
                    } else if (e.key === "Home") {
                      e.preventDefault();
                      moveFocus(0);
                    } else if (e.key === "End") {
                      e.preventDefault();
                      moveFocus(calendar.days.length - 1);
                    }
                  }}
                  className={`rounded-[var(--radius-sm)] border px-1.5 py-2 text-center font-mono text-[10px] sm:text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter ${intensityClass}`}
                >
                  <span className="block truncate">{day.label.split(" ")[1] ?? day.label}</span>
                  <span className="block text-[10px] opacity-85">{day.total}</span>
                </div>
              );
            })}
          </div>
          <p className="font-mono text-[11px] text-paper-dim">
            Each cell shows day of month and total recorded study actions for that local calendar date.
          </p>
        </div>
      )}
    </Card>
  );
}

function formatCoverageNote(coverage?: WeakTopicCoverage): string | null {
  if (!coverage) return null;
  if (coverage.attemptedQuestions === 0) {
    if (coverage.unansweredQuestions > 0) {
      return `No answered quiz questions in history (${coverage.unansweredQuestions} unanswered); quiz-based weak-topic matching requires answered attempts.`;
    }
    return "No attempted quiz questions recorded yet — weak-topic quiz matching appears after submitting a quiz.";
  }

  if (coverage.matchedAttemptedQuestions === 0) {
    return `0 of ${coverage.attemptedQuestions} attempted questions had reliable topic matches (${coverage.unmatchedAttemptedQuestions} unmatched); weak-topic signals reflect flags and flashcards only.`;
  }

  if (coverage.unmatchedAttemptedQuestions === 0) {
    return `Topic analysis covers all ${coverage.attemptedQuestions} attempted questions with reliable topic matches.`;
  }

  return `Topic analysis covers ${coverage.matchedAttemptedQuestions} of ${coverage.attemptedQuestions} attempted questions with reliable topic matches (${coverage.unmatchedAttemptedQuestions} unmatched).`;
}

export function WeakTopicsChart({
  weakTopics,
  coverage,
  onOpenTopic,
}: {
  weakTopics: readonly WeakTopicAnalysisItem[];
  coverage?: WeakTopicCoverage;
  onOpenTopic: (planId: string, tab: StudyTab) => void;
}) {
  const coverageNote = formatCoverageNote(coverage);

  if (weakTopics.length === 0) {
    return (
      <Card padding="md" className="space-y-2.5">
        <h3 className="font-display text-base font-semibold text-paper">Weak-topic analysis</h3>
        <p className="text-sm text-paper-dim leading-relaxed">
          No corroborated weak topics identified in this scope yet. Topics appear here when multiple quiz misses, struggling flashcards, or difficult/revision flags align.
        </p>
        {coverageNote && (
          <p className="text-xs font-mono text-paper-dim/90 pt-2 border-t border-ink-line/60">
            {coverageNote}
          </p>
        )}
      </Card>
    );
  }

  const maxScore = Math.max(1, ...weakTopics.map((w) => w.weaknessScore));

  return (
    <Card padding="md" className="space-y-4">
      <div>
        <h3 className="font-display text-base font-semibold text-paper">Weak-topic analysis</h3>
        <p className="text-xs text-paper-dim">
          Topics corroborated by repeated quiz misses, struggling flashcards, or difficult/revision flags
        </p>
      </div>

      <div className="space-y-3">
        {weakTopics.map((item) => {
          const widthPct = Math.max(15, Math.round((item.weaknessScore / maxScore) * 100));
          return (
            <div
              key={`${item.planId}-${item.topicOrder}`}
              className="rounded-[var(--radius-md)] bg-ink border border-coral/35 p-3 space-y-2"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-display text-sm font-semibold text-paper">
                    {item.topicTitle}
                  </p>
                  <p className="font-mono text-[11px] text-paper-dim">
                    {item.planSubject} · {item.reasons.join(" · ")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => onOpenTopic(item.planId, "timeline")}
                  >
                    Timeline
                  </Button>
                  {item.quizMissed > 0 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => onOpenTopic(item.planId, "quiz")}
                    >
                      Quiz
                    </Button>
                  )}
                </div>
              </div>
              <div className="w-full h-1.5 rounded-[var(--radius-pill)] bg-ink-line overflow-hidden">
                <div className="h-full bg-coral rounded-[var(--radius-pill)]" style={{ width: `${widthPct}%` }} />
              </div>
            </div>
          );
        })}
      </div>

      {coverageNote && (
        <p className="text-xs font-mono text-paper-dim/90 pt-2 border-t border-ink-line/60">
          {coverageNote}
        </p>
      )}
    </Card>
  );
}
