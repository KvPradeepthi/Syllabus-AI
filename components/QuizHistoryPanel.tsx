"use client";

import { Badge, Button, Card } from "@/components/ui";
import {
  computeQuizAnalytics,
  formatDurationSeconds,
  type QuizAttemptRecord,
} from "@/lib/quiz-engine";

export type QuizHistoryPanelProps = {
  history: readonly QuizAttemptRecord[];
  onRetryTopic?: (topicOrder: number) => void;
};

export function QuizHistoryPanel({ history, onRetryTopic }: QuizHistoryPanelProps) {
  const analytics = computeQuizAnalytics(history);
  if (!analytics) return null;

  return (
    <section aria-label="Quiz history and analytics" className="space-y-4 pt-6 border-t border-ink-line">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="font-display text-lg font-semibold text-paper">Attempt history &amp; analytics</h3>
        <span className="font-mono text-xs text-paper-dim">
          {analytics.totalAttempts} {analytics.totalAttempts === 1 ? "attempt" : "attempts"}
        </span>
      </div>

      {/* Analytics Cards */}
      <div
        className={`grid grid-cols-2 ${
          analytics.accuracyTrend ? "sm:grid-cols-5" : "sm:grid-cols-4"
        } gap-2.5`}
      >
        <Card padding="sm">
          <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">Latest</p>
          <p className="font-display text-xl font-semibold text-paper mt-1">
            {analytics.latestScore}/{analytics.latestTotal}
          </p>
          <p className="font-mono text-xs text-paper-dim">{analytics.latestAccuracy}%</p>
        </Card>

        <Card padding="sm">
          <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">Best</p>
          <p className="font-display text-xl font-semibold text-teal mt-1">
            {analytics.bestScore}/{analytics.bestTotal}
          </p>
          <p className="font-mono text-xs text-paper-dim">{analytics.bestAccuracy}%</p>
        </Card>

        <Card padding="sm">
          <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">Average</p>
          <p className="font-display text-xl font-semibold text-highlighter mt-1">
            {analytics.averageAccuracy}%
          </p>
          <p className="font-mono text-xs text-paper-dim">across attempts</p>
        </Card>

        <Card padding="sm">
          <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">Attempts</p>
          <p className="font-display text-xl font-semibold text-paper mt-1">
            {analytics.totalAttempts}
          </p>
          <p className="font-mono text-xs text-paper-dim">saved locally</p>
        </Card>

        {analytics.accuracyTrend && (
          <Card padding="sm" className="col-span-2 sm:col-span-1">
            <p className="font-mono text-[10px] uppercase tracking-wider text-paper-dim">Trend</p>
            <p
              className={`font-display text-xl font-semibold mt-1 ${
                analytics.accuracyTrend.direction === "improving"
                  ? "text-teal"
                  : analytics.accuracyTrend.direction === "declining"
                    ? "text-coral"
                    : "text-paper"
              }`}
            >
              {analytics.accuracyTrend.deltaPercent > 0
                ? `+${analytics.accuracyTrend.deltaPercent}%`
                : `${analytics.accuracyTrend.deltaPercent}%`}
            </p>
            <p className="font-mono text-xs text-paper-dim capitalize">
              {analytics.accuracyTrend.direction}
            </p>
          </Card>
        )}
      </div>

      {/* Weak Topics Across Attempts */}
      {analytics.weakTopics.length > 0 && (
        <Card padding="sm" className="space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
            Recurring weak topics
          </p>
          <div className="flex flex-wrap gap-2">
            {analytics.weakTopics.map((wt) => (
              <div
                key={wt.topicOrder}
                className="inline-flex items-center gap-2 rounded-[var(--radius-md)] border border-ink-line bg-ink px-3 py-1.5 text-xs"
              >
                <span className="text-paper">{wt.topicTitle}</span>
                <span className="font-mono text-coral">
                  {wt.totalMissed}/{wt.totalAsked} missed
                </span>
                {onRetryTopic && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onRetryTopic(wt.topicOrder)}
                  >
                    Practice
                  </Button>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}

      {/* Saved Attempts List */}
      <ul className="space-y-2">
        {history.map((attempt) => {
          const duration = formatDurationSeconds(attempt.durationSeconds);
          const dateLabel = new Date(attempt.completedAt).toLocaleString(undefined, {
            month: "short",
            day: "numeric",
            hour: "numeric",
            minute: "2-digit",
          });

          return (
            <li
              key={attempt.id}
              className="rounded-[var(--radius-md)] bg-ink-raised border border-ink-line px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="flex flex-wrap items-center gap-2">
                <Badge variant={attempt.mode === "exam" ? "accent" : "outline"} size="sm">
                  {attempt.mode === "exam" ? "Exam" : "Practice"}
                </Badge>
                {attempt.shuffled && (
                  <Badge variant="default" size="sm">
                    Shuffled
                  </Badge>
                )}
                <span className="font-mono text-xs text-paper-dim">{dateLabel}</span>
              </div>

              <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
                <span className="text-paper font-semibold">
                  {attempt.score}/{attempt.total} ({attempt.accuracyPercent}%)
                </span>
                <span className="text-paper-dim">
                  {attempt.correctCount}✓ · {attempt.incorrectCount}✗ · {attempt.unansweredCount}–
                </span>
                {duration && <span className="text-paper-dim">{duration}</span>}
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
