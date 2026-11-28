"use client";

import { useState } from "react";
import { BackupRestoreCard } from "@/components/BackupRestoreCard";
import {
  Badge,
  Button,
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
  ConfirmationDialog,
  EmptyState,
  ErrorState,
  ProgressBar,
  Skeleton,
} from "@/components/ui";
import type { SyllabusBackupEnvelope } from "@/lib/backup";
import {
  deriveDashboardMetrics,
  formatMinutes,
  getPlanProgressSummary,
} from "@/lib/dashboard-metrics";
import { getGeminiModelLabel } from "@/lib/gemini-config";
import type { StoredStudyPlan, StudyTab, SyllabusStoreState } from "@/lib/storage";

export type DashboardProps = {
  hydrated: boolean;
  plans: readonly StoredStudyPlan[];
  activePlan: StoredStudyPlan | null;
  storageWarning: string | null;
  onDismissStorageWarning?: () => void;
  onGenerateNew: () => void;
  onOpenPlan: (planId: string, initialTab?: StudyTab) => void;
  onDeletePlan: (planId: string) => void;
  onOpenAnalytics?: () => void;
  onOpenWorkspace?: () => void;
  onExportBackup?: () => SyllabusBackupEnvelope;
  onRestoreBackup?: (nextState: SyllabusStoreState) => { ok: boolean; error?: string };
};

function formatDateLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "Saved recently";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export default function Dashboard({
  hydrated,
  plans,
  activePlan,
  storageWarning,
  onDismissStorageWarning,
  onGenerateNew,
  onOpenPlan,
  onDeletePlan,
  onOpenAnalytics,
  onOpenWorkspace,
  onExportBackup,
  onRestoreBackup,
}: DashboardProps) {
  const [pendingDeletePlan, setPendingDeletePlan] = useState<StoredStudyPlan | null>(null);

  if (!hydrated) {
    return (
      <section aria-label="Loading workspace" className="max-w-5xl mx-auto w-full px-6 py-10 space-y-8">
        <div className="space-y-3">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-10 w-80 max-w-full" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-52" />
      </section>
    );
  }

  const metrics = deriveDashboardMetrics(plans);
  const activeSummary = activePlan ? getPlanProgressSummary(activePlan) : null;
  const activeModelLabel = getGeminiModelLabel(activePlan?.suite.modelUsed);

  const hasFlashcards = Boolean(activePlan && activePlan.suite.flashcards.length > 0);
  const hasQuiz = Boolean(activePlan && activePlan.suite.quiz.length > 0);

  return (
    <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Welcome / Header */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-5 pb-6 border-b border-ink-line/70">
        <div className="space-y-2 max-w-2xl">
          <p className="font-mono text-xs tracking-widest text-highlighter uppercase">
            SyllabusAI · Study Workspace
          </p>
          <h1 className="font-display text-3xl sm:text-4xl font-semibold text-paper leading-tight">
            {activePlan ? (
              <>
                Ready to pick up <span className="mark">{activePlan.suite.subject}</span>?
              </>
            ) : (
              <>
                Turn <span className="mark">chaos</span> into structured study.
              </>
            )}
          </h1>
          <p className="text-sm sm:text-base text-paper-dim leading-relaxed">
            Built for students and self-learners: organize AI-generated study plans, review
            spaced-repetition flashcards, take quizzes, and keep personal notes locally in this
            browser.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 lg:justify-end lg:max-w-[460px]">
          {onOpenWorkspace && (
            <Button variant="outline" size="md" onClick={onOpenWorkspace}>
              Saved workspace
            </Button>
          )}
          {onOpenAnalytics && (
            <Button variant="outline" size="md" onClick={onOpenAnalytics}>
              Study analytics
            </Button>
          )}
          {activePlan && (
            <Button
              variant="secondary"
              size="md"
              onClick={() => onOpenPlan(activePlan.id, "timeline")}
            >
              Continue learning
            </Button>
          )}
          <Button variant="primary" size="md" onClick={onGenerateNew}>
            Generate new study plan
          </Button>
        </div>
      </header>

      {storageWarning && (
        <ErrorState
          title="Storage notice"
          message={storageWarning}
          onRetry={onDismissStorageWarning}
          retryLabel="Dismiss"
        />
      )}

      {/* Overview cards */}
      <section aria-label="Study overview">
        <div
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            metrics.quizPerformance ? "lg:grid-cols-4" : "lg:grid-cols-3"
          } gap-4`}
        >
          <Card padding="md">
            <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
              Study plans created
            </p>
            <p className="font-display text-3xl font-semibold text-paper mt-2">
              {metrics.studyPlansCount}
            </p>
            <p className="text-xs text-paper-dim mt-1">
              {metrics.studyPlansCount === 1 ? "1 saved plan" : `${metrics.studyPlansCount} saved plans`}
            </p>
          </Card>

          <Card padding="md">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
                Topics &amp; progress
              </p>
              <Badge variant={metrics.studyProgressPercent === 100 && metrics.totalTopics > 0 ? "success" : "accent"}>
                {metrics.studyProgressPercent}%
              </Badge>
            </div>
            <p className="font-display text-3xl font-semibold text-paper mt-2">
              {metrics.topicsCompleted}
              <span className="text-base font-normal text-paper-dim"> / {metrics.totalTopics}</span>
            </p>
            <div className="mt-2.5 space-y-1.5">
              <ProgressBar value={metrics.topicsCompleted} max={Math.max(1, metrics.totalTopics)} />
              <p className="text-xs text-paper-dim">
                {metrics.topicsRemaining} remaining
              </p>
            </div>
          </Card>

          <Card padding="md">
            <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
              Flashcards available
            </p>
            <p className="font-display text-3xl font-semibold text-paper mt-2">
              {metrics.flashcardsAvailable}
            </p>
            <p className="text-xs text-paper-dim mt-1">
              {activePlan
                ? `${activePlan.suite.flashcards.length} in active plan`
                : "Across saved plans"}
            </p>
          </Card>

          {metrics.quizPerformance && (
            <Card padding="md">
              <div className="flex items-center justify-between gap-2">
                <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
                  Quiz performance
                </p>
                <Badge variant="success">
                  {metrics.quizPerformance.completedQuizzesCount} taken
                </Badge>
              </div>
              <p className="font-display text-3xl font-semibold text-paper mt-2">
                {metrics.quizPerformance.averagePercent}%
              </p>
              <p className="text-xs text-paper-dim mt-1">
                Latest: {metrics.quizPerformance.latestScore}/{metrics.quizPerformance.latestTotal} correct
              </p>
            </Card>
          )}
        </div>
      </section>

      {/* Main content grid: Active Study Plan + Quick Actions */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <section aria-label="Active study plan" className="lg:col-span-2">
          {activePlan && activeSummary ? (
            <Card variant="elevated" padding="lg">
              <CardHeader className="mb-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Badge variant="accent" dot>
                    Active study plan
                  </Badge>
                  <div className="flex flex-wrap items-center gap-2">
                    {activeModelLabel && <Badge variant="outline">{activeModelLabel}</Badge>}
                    <span className="font-mono text-xs text-paper-dim">
                      Added {formatDateLabel(activePlan.createdAt)}
                    </span>
                  </div>
                </div>
                <CardTitle className="text-2xl mt-2">{activePlan.suite.subject}</CardTitle>
                <CardDescription>
                  {activeSummary.totalTopics} topics · ~{formatMinutes(activeSummary.totalMinutes)} study time ·{" "}
                  {activeSummary.flashcardsCount} flashcards · {activeSummary.quizCount} quiz questions
                </CardDescription>
              </CardHeader>

              <CardContent className="space-y-4">
                <ProgressBar
                  label="Completion progress"
                  value={activeSummary.completedTopics}
                  max={Math.max(1, activeSummary.totalTopics)}
                  showValue
                  size="md"
                  variant={activeSummary.progressPercent === 100 && activeSummary.totalTopics > 0 ? "success" : "accent"}
                />
                {activePlan.progress.quizResult && (
                  <p className="font-mono text-xs text-teal">
                    Last quiz score: {activePlan.progress.quizResult.score} / {activePlan.progress.quizResult.total}
                  </p>
                )}
              </CardContent>

              <CardFooter className="flex-wrap">
                <span className="font-mono text-xs text-paper-dim">
                  {activeSummary.completedTopics} of {activeSummary.totalTopics} topics completed
                </span>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => onOpenPlan(activePlan.id, "timeline")}
                >
                  Continue studying
                </Button>
              </CardFooter>
            </Card>
          ) : (
            <EmptyState
              title="No active study plan"
              description="Upload a syllabus PDF, markdown file, image, or paste lecture notes to generate your first study timeline, flashcards, and quiz."
              action={
                <Button variant="primary" size="md" onClick={onGenerateNew}>
                  Generate study plan
                </Button>
              }
            />
          )}
        </section>

        <section aria-label="Quick actions">
          <Card padding="md">
            <CardHeader className="mb-3">
              <CardTitle className="text-base">Quick actions</CardTitle>
              <CardDescription>Jump directly to your next study step.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-2.5">
              <Button variant="primary" fullWidth onClick={onGenerateNew}>
                Generate study plan
              </Button>
              {activePlan && (
                <Button
                  variant="secondary"
                  fullWidth
                  onClick={() => onOpenPlan(activePlan.id, "timeline")}
                >
                  Continue studying
                </Button>
              )}
              {activePlan && hasFlashcards && (
                <Button
                  variant="outline"
                  fullWidth
                  onClick={() => onOpenPlan(activePlan.id, "flashcards")}
                >
                  Review flashcards ({activePlan.suite.flashcards.length})
                </Button>
              )}
              {activePlan && hasQuiz && (
                <Button
                  variant="outline"
                  fullWidth
                  onClick={() => onOpenPlan(activePlan.id, "quiz")}
                >
                  Take a quiz ({activePlan.suite.quiz.length} Qs)
                </Button>
              )}
              {onOpenAnalytics && (
                <Button variant="ghost" fullWidth onClick={onOpenAnalytics}>
                  View analytics &amp; insights
                </Button>
              )}
              {onOpenWorkspace && (
                <Button variant="ghost" fullWidth onClick={onOpenWorkspace}>
                  Open saved workspace
                </Button>
              )}
            </CardContent>
          </Card>
        </section>
      </div>

      {/* Recent study plans */}
      {plans.length > 0 && (
        <section aria-label="Recent study plans" className="space-y-4">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="font-display text-xl font-semibold text-paper">Recent study plans</h2>
            <span className="font-mono text-xs text-paper-dim">{plans.length} total</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {plans.map((plan) => {
              const isActive = activePlan?.id === plan.id;
              const summary = getPlanProgressSummary(plan);
              return (
                <Card
                  key={plan.id}
                  variant={isActive ? "accent" : "interactive"}
                  padding="md"
                  className="flex flex-col justify-between gap-4"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="font-display text-base font-semibold text-paper leading-snug">
                        {plan.suite.subject}
                      </h3>
                      {isActive && (
                        <Badge variant="accent" size="sm">
                          Active
                        </Badge>
                      )}
                    </div>
                    <p className="font-mono text-xs text-paper-dim">
                      {summary.totalTopics} {summary.totalTopics === 1 ? "topic" : "topics"} ·{" "}
                      {summary.flashcardsCount} {summary.flashcardsCount === 1 ? "card" : "cards"} · ~
                      {formatMinutes(summary.totalMinutes)} · {formatDateLabel(plan.createdAt)}
                    </p>
                    <ProgressBar
                      value={summary.completedTopics}
                      max={Math.max(1, summary.totalTopics)}
                      size="sm"
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-ink-line/60">
                    <Button
                      variant={isActive ? "primary" : "secondary"}
                      size="sm"
                      onClick={() => onOpenPlan(plan.id, "timeline")}
                    >
                      {isActive ? "Continue" : "Open"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setPendingDeletePlan(plan)}
                      aria-label={`Delete ${plan.suite.subject}`}
                    >
                      Delete
                    </Button>
                  </div>
                </Card>
              );
            })}
          </div>
        </section>
      )}

      {hydrated && onExportBackup && onRestoreBackup && (
        <BackupRestoreCard
          currentPlansCount={plans.length}
          onExportBackup={onExportBackup}
          onRestoreBackup={onRestoreBackup}
        />
      )}

      <ConfirmationDialog
        open={pendingDeletePlan !== null}
        title="Delete study plan?"
        description={
          pendingDeletePlan
            ? `Remove "${pendingDeletePlan.suite.subject}" from your saved local study plans? This cannot be undone.`
            : ""
        }
        confirmLabel="Delete plan"
        variant="danger"
        onCancel={() => setPendingDeletePlan(null)}
        onConfirm={() => {
          if (pendingDeletePlan) {
            onDeletePlan(pendingDeletePlan.id);
          }
          setPendingDeletePlan(null);
        }}
      />
    </div>
  );
}
