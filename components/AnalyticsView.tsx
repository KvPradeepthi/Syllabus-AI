"use client";

import { useState } from "react";
import {
  ActivityCalendar,
  FlashcardMasteryChart,
  PlanComparisonChart,
  QuizTrendChart,
  WeakTopicsChart,
} from "@/components/AnalyticsCharts";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ProgressBar,
  Select,
  Skeleton,
} from "@/components/ui";
import {
  analyzeWeakTopics,
  buildActivityCalendar,
  computeStudyAnalytics,
  computeWeakTopicCoverage,
  generateStudyInsights,
  selectPlansInScope,
  type AnalyticsScope,
} from "@/lib/analytics";
import type { StoredStudyPlan, StudyActivityEvent, StudyTab } from "@/lib/storage";

export type AnalyticsViewProps = {
  hydrated: boolean;
  plans: readonly StoredStudyPlan[];
  activePlan: StoredStudyPlan | null;
  activityLog: readonly StudyActivityEvent[];
  onBackToDashboard: () => void;
  onGenerateNew: () => void;
  onOpenPlanSection: (planId: string, tab: StudyTab) => void;
};

export default function AnalyticsView({
  hydrated,
  plans,
  activePlan,
  activityLog,
  onBackToDashboard,
  onGenerateNew,
  onOpenPlanSection,
}: AnalyticsViewProps) {
  const [scope, setScope] = useState<AnalyticsScope>("all");

  if (!hydrated) {
    return (
      <section aria-label="Loading analytics" className="max-w-5xl mx-auto w-full px-6 py-10 space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
        <Skeleton className="h-64" />
      </section>
    );
  }

  if (plans.length === 0) {
    return (
      <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-5 border-b border-ink-line/70">
          <div>
            <p className="font-mono text-xs tracking-widest text-highlighter uppercase">
              SyllabusAI · Study Analytics
            </p>
            <h1 className="font-display text-3xl font-semibold text-paper mt-1">
              Learning Analytics &amp; Insights
            </h1>
          </div>
          <Button variant="outline" size="sm" onClick={onBackToDashboard}>
            ← Dashboard
          </Button>
        </div>

        <EmptyState
          title="No study analytics available yet"
          description="Generate your first study plan and begin completing topics, reviewing flashcards, or taking quizzes to unlock real analytics and personalized insights."
          action={
            <Button variant="primary" size="md" onClick={onGenerateNew}>
              Generate study plan
            </Button>
          }
        />
      </div>
    );
  }

  const effectiveScope: AnalyticsScope =
    scope === "all" || plans.some((p) => p.id === scope) ? scope : "all";
  const plansInScope = selectPlansInScope(plans, effectiveScope);
  const analytics = computeStudyAnalytics(plansInScope);
  const calendar = buildActivityCalendar(activityLog, plansInScope, 28);
  const weakTopics = analyzeWeakTopics(plansInScope);
  const weakTopicCoverage = computeWeakTopicCoverage(plansInScope);
  const insights = generateStudyInsights(analytics, weakTopics, plansInScope);

  const scopeOptions = [
    { value: "all", label: `All study plans (${plans.length})` },
    ...plans.map((p) => ({
      value: p.id,
      label: `${p.suite.subject}${activePlan?.id === p.id ? " (Current)" : ""}`,
    })),
  ];

  const isGlobal = effectiveScope === "all";

  return (
    <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      {/* Header & Scope Selector */}
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-ink-line/70">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-xs tracking-widest text-highlighter uppercase">
              SyllabusAI · Study Analytics
            </p>
            <Badge variant={isGlobal ? "accent" : "success"}>
              {isGlobal ? "Global scope" : `Plan: ${plansInScope[0]?.suite.subject}`}
            </Badge>
          </div>
          <h1 className="font-display text-3xl font-semibold text-paper">
            Learning Analytics &amp; Insights
          </h1>
          <p className="text-sm text-paper-dim">
            All metrics, trends, and recommendations are calculated strictly from your persisted study records.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto shrink-0">
          <div className="w-full sm:w-60">
            <Select
              aria-label="Analytics scope"
              value={effectiveScope}
              onChange={(e) => setScope(e.target.value)}
              options={scopeOptions}
            />
          </div>
          <Button variant="outline" size="md" onClick={onBackToDashboard}>
            ← Dashboard
          </Button>
        </div>
      </header>

      {/* Core Metric Cards */}
      <section aria-label="Analytics summary metrics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Card padding="md" className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
                Topic completion
              </p>
              <Badge variant={analytics.topicCompletionPercent === 100 && analytics.totalTopics > 0 ? "success" : "accent"}>
                {analytics.topicCompletionPercent}%
              </Badge>
            </div>
            <p className="font-display text-2xl font-semibold text-paper">
              {analytics.completedTopics}
              <span className="text-sm font-normal text-paper-dim"> / {analytics.totalTopics}</span>
            </p>
            <ProgressBar
              value={analytics.completedTopics}
              max={Math.max(1, analytics.totalTopics)}
            />
            <p className="text-xs text-paper-dim">
              {isGlobal ? `Across ${analytics.totalPlans} study plans` : "In selected plan"}
            </p>
          </Card>

          <Card padding="md" className="space-y-1.5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
              Flashcards
            </p>
            <p className="font-display text-2xl font-semibold text-paper">
              {analytics.masteredFlashcards}
              <span className="text-sm font-normal text-paper-dim">
                {" "}
                / {analytics.totalFlashcards} mastered
              </span>
            </p>
            <p className="text-xs text-paper-dim">
              {analytics.dueFlashcards} due · {analytics.reviewedFlashcards} reviewed
            </p>
          </Card>

          <Card padding="md" className="space-y-1.5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
              Quiz performance
            </p>
            <p className="font-display text-2xl font-semibold text-paper">
              {analytics.averageQuizAccuracy !== null
                ? `${analytics.averageQuizAccuracy}% avg`
                : "No attempts"}
            </p>
            <p className="text-xs text-paper-dim">
              {analytics.totalQuizAttempts > 0
                ? `${analytics.totalQuizAttempts} attempts · Latest ${analytics.latestQuizAccuracy}% · Best ${analytics.bestQuizAccuracy}%`
                : "Take a quiz to see accuracy metrics"}
            </p>
          </Card>

          <Card padding="md" className="space-y-1.5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-paper-dim">
              Weak topics
            </p>
            <p className="font-display text-2xl font-semibold text-paper">
              {weakTopics.length}
            </p>
            <p className="text-xs text-paper-dim">
              {weakTopics.length > 0
                ? `Top focus: ${weakTopics[0].topicTitle}`
                : "No corroborated weak topics"}
            </p>
          </Card>
        </div>
      </section>

      {/* Personalized Insights */}
      <section aria-label="Personalized insights" className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <h2 className="font-display text-xl font-semibold text-paper">Personalized insights</h2>
          <span className="font-mono text-xs text-paper-dim">{insights.length} active</span>
        </div>

        {insights.length === 0 ? (
          <Card padding="md">
            <p className="text-sm text-paper-dim">
              No actionable insights triggered yet — study topics, review flashcards, or complete quizzes to surface tailored recommendations.
            </p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {insights.map((insight) => (
              <Card
                key={insight.id}
                padding="md"
                variant={
                  insight.severity === "warning"
                    ? "danger"
                    : insight.severity === "positive"
                      ? "success"
                      : "default"
                }
                className="flex flex-col justify-between gap-3"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="font-display text-base font-semibold text-paper">
                      {insight.title}
                    </h3>
                    <Badge variant="outline" size="sm" wrap>
                      {insight.supportingMetric}
                    </Badge>
                  </div>
                  <p className="text-sm text-paper-dim leading-relaxed">{insight.explanation}</p>
                </div>

                <div className="pt-2 border-t border-ink-line/50">
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => onOpenPlanSection(insight.actionPlanId, insight.actionTab)}
                  >
                    {insight.actionLabel}
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        )}
      </section>

      {/* Visualizations Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <QuizTrendChart points={analytics.quizTrendPoints} />
        <FlashcardMasteryChart analytics={analytics} />
      </div>

      {/* Study Activity Calendar */}
      <ActivityCalendar calendar={calendar} />

      {/* Weak Topics + Plan Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <WeakTopicsChart
          weakTopics={weakTopics}
          coverage={weakTopicCoverage}
          onOpenTopic={onOpenPlanSection}
        />
        <PlanComparisonChart rows={analytics.planComparisons} onOpenPlan={onOpenPlanSection} />
      </div>
    </div>
  );
}
