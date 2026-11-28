import type { StoredStudyPlan } from "@/lib/storage";
import type { TimelineItem } from "@/lib/types";

export type PlanProgressSummary = {
  totalTopics: number;
  completedTopics: number;
  inProgressTopics: number;
  remainingTopics: number;
  progressPercent: number;
  totalMinutes: number;
  completedMinutes: number;
  remainingMinutes: number;
  revisionTopics: number;
  difficultTopics: number;
  flashcardsCount: number;
  quizCount: number;
};

export type PeriodProgressItem = {
  label: string;
  totalTopics: number;
  completedTopics: number;
  percent: number;
};

export type DashboardMetrics = {
  studyPlansCount: number;
  topicsCompleted: number;
  topicsRemaining: number;
  totalTopics: number;
  studyProgressPercent: number;
  flashcardsAvailable: number;
  quizPerformance: {
    completedQuizzesCount: number;
    averagePercent: number;
    latestScore: number;
    latestTotal: number;
  } | null;
};

export function getPlanProgressSummary(plan: StoredStudyPlan): PlanProgressSummary {
  const completedSet = new Set(plan.progress.completedTopicOrders);
  const inProgressSet = new Set(plan.progress.inProgressTopicOrders);
  const totalTopics = plan.suite.timeline.length;

  let completedTopics = 0;
  let inProgressTopics = 0;
  let totalMinutes = 0;
  let completedMinutes = 0;

  for (const item of plan.suite.timeline) {
    const mins = typeof item.estimatedMinutes === "number" && item.estimatedMinutes > 0
      ? item.estimatedMinutes
      : 0;
    totalMinutes += mins;
    if (completedSet.has(item.order)) {
      completedTopics += 1;
      completedMinutes += mins;
    } else if (inProgressSet.has(item.order)) {
      inProgressTopics += 1;
    }
  }

  const remainingTopics = Math.max(0, totalTopics - completedTopics);
  const remainingMinutes = Math.max(0, totalMinutes - completedMinutes);
  const progressPercent = totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

  return {
    totalTopics,
    completedTopics,
    inProgressTopics,
    remainingTopics,
    progressPercent,
    totalMinutes,
    completedMinutes,
    remainingMinutes,
    revisionTopics: plan.progress.revisionTopicOrders.length,
    difficultTopics: plan.progress.difficultTopicOrders.length,
    flashcardsCount: plan.suite.flashcards.length,
    quizCount: plan.suite.quiz.length,
  };
}

/**
 * Computes progress grouped by Day/Week ONLY when the timeline topics themselves
 * explicitly contain Day/Week markers (e.g. "Week 1: ..." or "Day 2 - ...").
 * Returns an empty array otherwise to avoid fabricating artificial schedule periods.
 */
export function getPeriodProgress(
  items: readonly TimelineItem[],
  completedTopicOrders: readonly number[]
): PeriodProgressItem[] {
  const completedSet = new Set(completedTopicOrders);
  const buckets = new Map<string, { total: number; completed: number }>();

  for (const item of items) {
    const match = item.topic.match(/\b(Week|Day)\s+(\d+)\b/i);
    if (!match) continue;
    const label = `${match[1][0].toUpperCase()}${match[1].slice(1).toLowerCase()} ${match[2]}`;
    const bucket = buckets.get(label) ?? { total: 0, completed: 0 };
    bucket.total += 1;
    if (completedSet.has(item.order)) {
      bucket.completed += 1;
    }
    buckets.set(label, bucket);
  }

  if (buckets.size < 2) return [];

  return Array.from(buckets.entries()).map(([label, counts]) => ({
    label,
    totalTopics: counts.total,
    completedTopics: counts.completed,
    percent: counts.total > 0 ? Math.round((counts.completed / counts.total) * 100) : 0,
  }));
}

export function deriveDashboardMetrics(plans: readonly StoredStudyPlan[]): DashboardMetrics {
  let totalTopics = 0;
  let topicsCompleted = 0;
  let flashcardsAvailable = 0;
  const quizResults: Array<{ score: number; total: number; completedAt: string }> = [];

  for (const plan of plans) {
    const summary = getPlanProgressSummary(plan);
    totalTopics += summary.totalTopics;
    topicsCompleted += summary.completedTopics;
    flashcardsAvailable += summary.flashcardsCount;
    if (plan.progress.quizResult) {
      quizResults.push(plan.progress.quizResult);
    }
  }

  const topicsRemaining = Math.max(0, totalTopics - topicsCompleted);
  const studyProgressPercent =
    totalTopics > 0 ? Math.round((topicsCompleted / totalTopics) * 100) : 0;

  const validResults = quizResults.filter(
    (r) => typeof r.total === "number" && Number.isFinite(r.total) && r.total > 0
  );
  let quizPerformance: DashboardMetrics["quizPerformance"] = null;
  if (validResults.length > 0) {
    const sorted = validResults
      .slice()
      .sort((a, b) => (Date.parse(b.completedAt) || 0) - (Date.parse(a.completedAt) || 0));
    const totalPercent = validResults.reduce(
      (sum, result) => sum + (result.score / result.total) * 100,
      0
    );
    quizPerformance = {
      completedQuizzesCount: validResults.length,
      averagePercent: Math.round(totalPercent / validResults.length),
      latestScore: sorted[0].score,
      latestTotal: sorted[0].total,
    };
  }

  return {
    studyPlansCount: plans.length,
    topicsCompleted,
    topicsRemaining,
    totalTopics,
    studyProgressPercent,
    flashcardsAvailable,
    quizPerformance,
  };
}

export function formatMinutes(totalMinutes: number): string {
  if (!Number.isFinite(totalMinutes) || totalMinutes <= 0) return "0m";
  const rounded = Math.round(totalMinutes);
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hours > 0 && mins > 0) return `${hours}h ${mins}m`;
  if (hours > 0) return `${hours}h`;
  return `${mins}m`;
}
