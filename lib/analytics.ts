import { getPlanProgressSummary } from "@/lib/dashboard-metrics";
import { getFlashcardIndicesForTopic } from "@/lib/flashcard-topics";
import {
  computeQuizAnalytics,
  findReliableTopicForQuestion,
  isValidOptionIndex,
  type QuizMode,
} from "@/lib/quiz-engine";
import { computeFlashcardMetrics } from "@/lib/spaced-repetition";
import type { StoredStudyPlan, StudyActivityEvent, StudyTab } from "@/lib/storage";

export type AnalyticsScope = "all" | string; // "all" or a specific plan.id

export type QuizTrendPoint = {
  attemptId: string;
  completedAt: string;
  dateLabel: string;
  accuracyPercent: number;
  score: number;
  total: number;
  mode: QuizMode;
  planId: string;
  planSubject: string;
};

export type PlanComparisonRow = {
  planId: string;
  subject: string;
  totalTopics: number;
  completedTopics: number;
  topicCompletionPercent: number;
  totalFlashcards: number;
  masteredFlashcards: number;
  dueFlashcards: number;
  attemptsCount: number;
  latestQuizAccuracy: number | null;
};

export type StudyAnalyticsSummary = {
  totalPlans: number;
  totalTopics: number;
  completedTopics: number;
  inProgressTopics: number;
  pendingTopics: number;
  topicCompletionPercent: number;
  totalFlashcards: number;
  masteredFlashcards: number;
  learningFlashcards: number;
  newFlashcards: number;
  dueFlashcards: number;
  reviewedFlashcards: number;
  totalQuizAttempts: number;
  latestQuizAccuracy: number | null;
  bestQuizAccuracy: number | null;
  averageQuizAccuracy: number | null;
  quizTrendPoints: QuizTrendPoint[];
  planComparisons: PlanComparisonRow[];
};

export type ActivityDayCell = {
  dateKey: string;
  label: string;
  topicsCompleted: number;
  flashcardsReviewed: number;
  quizzesCompleted: number;
  total: number;
};

export type ActivityCalendarSummary = {
  days: ActivityDayCell[];
  totalEvents: number;
  activeDays: number;
  maxDayTotal: number;
};

export type WeakTopicAnalysisItem = {
  planId: string;
  planSubject: string;
  topicOrder: number;
  topicTitle: string;
  quizAsked: number;
  quizMissed: number;
  strugglingFlashcards: number;
  isDifficult: boolean;
  isRevision: boolean;
  weaknessScore: number;
  reasons: string[];
};

export type WeakTopicCoverage = {
  attemptedQuestions: number;
  matchedAttemptedQuestions: number;
  unmatchedAttemptedQuestions: number;
  unansweredQuestions: number;
  coveragePercent: number | null;
};

export type StudyInsightSeverity = "positive" | "info" | "warning";

export type StudyInsight = {
  id: string;
  severity: StudyInsightSeverity;
  title: string;
  explanation: string;
  supportingMetric: string;
  actionLabel: string;
  actionPlanId: string;
  actionTab: StudyTab;
};

function parseTimestampMs(iso: string): number {
  const ms = Date.parse(iso);
  return Number.isNaN(ms) ? 0 : ms;
}

function formatShortAttemptDate(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return "Unknown date";
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function selectPlansInScope(
  plans: readonly StoredStudyPlan[],
  scope: AnalyticsScope
): StoredStudyPlan[] {
  if (scope === "all") return plans.slice();
  const match = plans.find((p) => p.id === scope);
  return match ? [match] : [];
}

export function computeStudyAnalytics(
  plansInScope: readonly StoredStudyPlan[],
  now: Date = new Date()
): StudyAnalyticsSummary {
  let totalTopics = 0;
  let completedTopics = 0;
  let inProgressTopics = 0;

  let totalFlashcards = 0;
  let masteredFlashcards = 0;
  let learningFlashcards = 0;
  let newFlashcards = 0;
  let dueFlashcards = 0;
  let reviewedFlashcards = 0;

  const allAttempts: Array<{
    planId: string;
    planSubject: string;
    attempt: StoredStudyPlan["progress"]["quizHistory"][number];
  }> = [];

  const planComparisons: PlanComparisonRow[] = [];

  for (const plan of plansInScope) {
    const topicSummary = getPlanProgressSummary(plan);
    totalTopics += topicSummary.totalTopics;
    completedTopics += topicSummary.completedTopics;
    inProgressTopics += topicSummary.inProgressTopics;

    const cardMetrics = computeFlashcardMetrics(
      plan.suite.flashcards.length,
      plan.progress.flashcardReviews,
      now
    );
    totalFlashcards += cardMetrics.total;
    masteredFlashcards += cardMetrics.mastered;
    learningFlashcards += cardMetrics.learning;
    newFlashcards += cardMetrics.newCount;
    dueFlashcards += cardMetrics.due;
    reviewedFlashcards += cardMetrics.total - cardMetrics.newCount;

    const sortedPlanAttempts = plan.progress.quizHistory
      .slice()
      .sort((a, b) => parseTimestampMs(b.completedAt) - parseTimestampMs(a.completedAt));

    for (const attempt of sortedPlanAttempts) {
      allAttempts.push({
        planId: plan.id,
        planSubject: plan.suite.subject,
        attempt,
      });
    }

    planComparisons.push({
      planId: plan.id,
      subject: plan.suite.subject,
      totalTopics: topicSummary.totalTopics,
      completedTopics: topicSummary.completedTopics,
      topicCompletionPercent: topicSummary.progressPercent,
      totalFlashcards: cardMetrics.total,
      masteredFlashcards: cardMetrics.mastered,
      dueFlashcards: cardMetrics.due,
      attemptsCount: sortedPlanAttempts.length,
      latestQuizAccuracy: sortedPlanAttempts[0]?.accuracyPercent ?? null,
    });
  }

  const pendingTopics = Math.max(0, totalTopics - completedTopics);
  const topicCompletionPercent =
    totalTopics > 0 ? Math.round((completedTopics / totalTopics) * 100) : 0;

  const quizStats = computeQuizAnalytics(allAttempts.map((entry) => entry.attempt));

  const quizTrendPoints: QuizTrendPoint[] = allAttempts
    .slice()
    .sort((a, b) => parseTimestampMs(a.attempt.completedAt) - parseTimestampMs(b.attempt.completedAt))
    .map(({ planId, planSubject, attempt }) => ({
      attemptId: attempt.id,
      completedAt: attempt.completedAt,
      dateLabel: formatShortAttemptDate(attempt.completedAt),
      accuracyPercent: attempt.accuracyPercent,
      score: attempt.score,
      total: attempt.total,
      mode: attempt.mode,
      planId,
      planSubject,
    }));

  return {
    totalPlans: plansInScope.length,
    totalTopics,
    completedTopics,
    inProgressTopics,
    pendingTopics,
    topicCompletionPercent,
    totalFlashcards,
    masteredFlashcards,
    learningFlashcards,
    newFlashcards,
    dueFlashcards,
    reviewedFlashcards,
    totalQuizAttempts: quizStats?.totalAttempts ?? 0,
    latestQuizAccuracy: quizStats?.latestAccuracy ?? null,
    bestQuizAccuracy: quizStats?.bestAccuracy ?? null,
    averageQuizAccuracy: quizStats?.averageAccuracy ?? null,
    quizTrendPoints,
    planComparisons,
  };
}

export function buildActivityCalendar(
  activityLog: readonly StudyActivityEvent[],
  plansInScope: readonly StoredStudyPlan[],
  daysCount: number = 28,
  now: Date = new Date()
): ActivityCalendarSummary {
  const allowedPlanIds = new Set(plansInScope.map((p) => p.id));
  const safeDays = Math.max(1, daysCount);

  const dayAnchor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const countsByKey = new Map<
    string,
    { topicsCompleted: number; flashcardsReviewed: number; quizzesCompleted: number }
  >();

  for (const event of activityLog) {
    if (!allowedPlanIds.has(event.planId)) continue;
    const parsed = new Date(event.timestamp);
    if (Number.isNaN(parsed.getTime())) continue;
    const key = toLocalDateKey(parsed);
    const bucket = countsByKey.get(key) ?? {
      topicsCompleted: 0,
      flashcardsReviewed: 0,
      quizzesCompleted: 0,
    };
    if (event.type === "topic_completed") bucket.topicsCompleted += 1;
    else if (event.type === "flashcard_reviewed") bucket.flashcardsReviewed += 1;
    else if (event.type === "quiz_completed") bucket.quizzesCompleted += 1;
    countsByKey.set(key, bucket);
  }

  const days: ActivityDayCell[] = [];
  let totalEvents = 0;
  let activeDays = 0;
  let maxDayTotal = 0;

  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    const cellDate = new Date(dayAnchor);
    cellDate.setDate(dayAnchor.getDate() - offset);
    const dateKey = toLocalDateKey(cellDate);
    const counts = countsByKey.get(dateKey) ?? {
      topicsCompleted: 0,
      flashcardsReviewed: 0,
      quizzesCompleted: 0,
    };
    const total =
      counts.topicsCompleted + counts.flashcardsReviewed + counts.quizzesCompleted;
    totalEvents += total;
    if (total > 0) activeDays += 1;
    if (total > maxDayTotal) maxDayTotal = total;

    days.push({
      dateKey,
      label: cellDate.toLocaleDateString(undefined, { month: "short", day: "numeric" }),
      topicsCompleted: counts.topicsCompleted,
      flashcardsReviewed: counts.flashcardsReviewed,
      quizzesCompleted: counts.quizzesCompleted,
      total,
    });
  }

  return {
    days,
    totalEvents,
    activeDays,
    maxDayTotal,
  };
}

/**
 * Weak-topic analysis combines reliable quiz misses, struggling flashcards, and explicit
 * difficult/revision flags. A topic is only flagged when corroborated (e.g. >= 2 missed quiz
 * items, OR >= 1 missed quiz item plus another signal such as difficult/revision flag or
 * struggling flashcard, OR explicit difficult+revision flags, OR >= 2 struggling flashcards)
 * so a single ambiguous match never unfairly penalizes a topic.
 */
export function analyzeWeakTopics(
  plansInScope: readonly StoredStudyPlan[]
): WeakTopicAnalysisItem[] {
  const results: WeakTopicAnalysisItem[] = [];

  for (const plan of plansInScope) {
    const difficultSet = new Set(plan.progress.difficultTopicOrders);
    const revisionSet = new Set(plan.progress.revisionTopicOrders);

    const quizCountsByOrder = new Map<number, { asked: number; missed: number }>();

    for (const attempt of plan.progress.quizHistory) {
      for (let pos = 0; pos < attempt.questionIndices.length; pos += 1) {
        const qIdx = attempt.questionIndices[pos];
        const question = plan.suite.quiz[qIdx];
        if (!question) continue;

        const topic = findReliableTopicForQuestion(
          qIdx,
          plan.suite.timeline,
          plan.suite.quiz
        );
        if (!topic) continue;

        const selected = attempt.answers[pos] ?? null;
        const isCorrect =
          selected !== null &&
          isValidOptionIndex(question.correctIndex, question.options.length) &&
          selected === question.correctIndex;

        const bucket = quizCountsByOrder.get(topic.order) ?? { asked: 0, missed: 0 };
        bucket.asked += 1;
        if (!isCorrect) bucket.missed += 1;
        quizCountsByOrder.set(topic.order, bucket);
      }
    }

    for (const topic of plan.suite.timeline) {
      const quizStats = quizCountsByOrder.get(topic.order) ?? { asked: 0, missed: 0 };
      const matchedCardIndices = getFlashcardIndicesForTopic(topic, plan.suite.flashcards);

      let strugglingFlashcards = 0;
      for (const cardIdx of matchedCardIndices) {
        const review = plan.progress.flashcardReviews[String(cardIdx)];
        if (
          review &&
          (review.latestResponse === "didnt_know" || review.latestResponse === "almost")
        ) {
          strugglingFlashcards += 1;
        }
      }

      const isDifficult = difficultSet.has(topic.order);
      const isRevision = revisionSet.has(topic.order);

      const qualifies =
        quizStats.missed >= 2 ||
        (quizStats.missed >= 1 &&
          (isDifficult ||
            isRevision ||
            strugglingFlashcards >= 1 ||
            (quizStats.asked >= 2 && quizStats.missed / quizStats.asked >= 0.5))) ||
        (isDifficult && isRevision) ||
        strugglingFlashcards >= 2 ||
        (isDifficult && strugglingFlashcards >= 1) ||
        (isRevision && strugglingFlashcards >= 1);

      if (!qualifies) continue;

      const reasons: string[] = [];
      if (quizStats.missed > 0) {
        reasons.push(`${quizStats.missed}/${quizStats.asked} quiz missed`);
      }
      if (strugglingFlashcards > 0) {
        reasons.push(
          `${strugglingFlashcards} ${strugglingFlashcards === 1 ? "flashcard" : "flashcards"} to reinforce`
        );
      }
      if (isDifficult) reasons.push("Marked difficult");
      if (isRevision) reasons.push("Flagged for revision");

      const weaknessScore =
        quizStats.missed * 3 +
        strugglingFlashcards * 2 +
        (isDifficult ? 2 : 0) +
        (isRevision ? 1 : 0);

      results.push({
        planId: plan.id,
        planSubject: plan.suite.subject,
        topicOrder: topic.order,
        topicTitle: topic.topic,
        quizAsked: quizStats.asked,
        quizMissed: quizStats.missed,
        strugglingFlashcards,
        isDifficult,
        isRevision,
        weaknessScore,
        reasons,
      });
    }
  }

  return results.sort((a, b) => b.weaknessScore - a.weaknessScore);
}

/**
 * Calculates how many attempted (answered) quiz questions across quizHistory
 * could be reliably matched to timeline topics vs. unmatched.
 * Unanswered questions are tracked separately and not counted as attempted.
 */
export function computeWeakTopicCoverage(
  plansInScope: readonly StoredStudyPlan[]
): WeakTopicCoverage {
  let attemptedQuestions = 0;
  let matchedAttemptedQuestions = 0;
  let unansweredQuestions = 0;

  for (const plan of plansInScope) {
    for (const attempt of plan.progress.quizHistory) {
      for (let pos = 0; pos < attempt.questionIndices.length; pos += 1) {
        const qIdx = attempt.questionIndices[pos];
        const question = plan.suite.quiz[qIdx];
        if (!question) continue;

        const selected = attempt.answers[pos] ?? null;
        if (!isValidOptionIndex(selected, question.options.length)) {
          unansweredQuestions += 1;
          continue;
        }

        attemptedQuestions += 1;
        const matchedTopic = findReliableTopicForQuestion(
          qIdx,
          plan.suite.timeline,
          plan.suite.quiz
        );
        if (matchedTopic) {
          matchedAttemptedQuestions += 1;
        }
      }
    }
  }

  const unmatchedAttemptedQuestions = Math.max(
    0,
    attemptedQuestions - matchedAttemptedQuestions
  );
  const coveragePercent =
    attemptedQuestions > 0
      ? Math.round((matchedAttemptedQuestions / attemptedQuestions) * 100)
      : null;

  return {
    attemptedQuestions,
    matchedAttemptedQuestions,
    unmatchedAttemptedQuestions,
    unansweredQuestions,
    coveragePercent,
  };
}

export function generateStudyInsights(
  analytics: StudyAnalyticsSummary,
  weakTopics: readonly WeakTopicAnalysisItem[],
  plansInScope: readonly StoredStudyPlan[]
): StudyInsight[] {
  if (plansInScope.length === 0) return [];

  const insights: StudyInsight[] = [];

  // 1. Quiz accuracy improved between attempts (per-plan check for truthful delta)
  for (const plan of plansInScope) {
    const planQuizStats = computeQuizAnalytics(plan.progress.quizHistory);
    if (planQuizStats?.accuracyTrend && planQuizStats.accuracyTrend.deltaPercent >= 10) {
      insights.push({
        id: `quiz-improved-${plan.id}`,
        severity: "positive",
        title: `Quiz accuracy improved in ${plan.suite.subject}`,
        explanation: `Your latest quiz score rose by +${planQuizStats.accuracyTrend.deltaPercent}% compared to your first recorded attempt.`,
        supportingMetric: `${planQuizStats.latestAccuracy}% latest (${planQuizStats.totalAttempts} attempts)`,
        actionLabel: "Open quiz",
        actionPlanId: plan.id,
        actionTab: "quiz",
      });
      break;
    }
  }

  // 2. Weak topic detected
  if (weakTopics.length > 0) {
    const topWeak = weakTopics[0];
    insights.push({
      id: `weak-topic-${topWeak.planId}-${topWeak.topicOrder}`,
      severity: "warning",
      title: `Focus topic: ${topWeak.topicTitle}`,
      explanation: `Multiple signals indicate "${topWeak.topicTitle}" in ${topWeak.planSubject} needs reinforcement.`,
      supportingMetric: topWeak.reasons.join(" · "),
      actionLabel: topWeak.quizMissed > 0 ? "Retry quiz" : "Open topic in timeline",
      actionPlanId: topWeak.planId,
      actionTab: topWeak.quizMissed > 0 ? "quiz" : "timeline",
    });
  }

  // 3. Due flashcards waiting
  const planWithMostDue = plansInScope
    .map((plan) => ({
      plan,
      due: computeFlashcardMetrics(plan.suite.flashcards.length, plan.progress.flashcardReviews)
        .due,
    }))
    .filter((entry) => entry.due > 0)
    .sort((a, b) => b.due - a.due)[0];

  if (planWithMostDue && analytics.dueFlashcards > 0) {
    insights.push({
      id: `due-cards-${planWithMostDue.plan.id}`,
      severity: "info",
      title: `${analytics.dueFlashcards} ${analytics.dueFlashcards === 1 ? "flashcard is" : "flashcards are"} due for review`,
      explanation: `${planWithMostDue.plan.suite.subject} has ${planWithMostDue.due} card${planWithMostDue.due === 1 ? "" : "s"} ready for spaced repetition right now.`,
      supportingMetric: `${analytics.masteredFlashcards}/${analytics.totalFlashcards} mastered`,
      actionLabel: "Start due revision",
      actionPlanId: planWithMostDue.plan.id,
      actionTab: "flashcards",
    });
  }

  // 4. Difficult topics flagged
  const difficultPlan = plansInScope.find(
    (plan) => plan.progress.difficultTopicOrders.length > 0
  );
  if (difficultPlan) {
    const count = difficultPlan.progress.difficultTopicOrders.length;
    insights.push({
      id: `difficult-${difficultPlan.id}`,
      severity: "info",
      title: `${count} difficult ${count === 1 ? "topic" : "topics"} marked in ${difficultPlan.suite.subject}`,
      explanation: "Revisit topics you flagged as difficult and review their attached notes.",
      supportingMetric: `${count} flagged difficult`,
      actionLabel: "Review difficult topics",
      actionPlanId: difficultPlan.id,
      actionTab: "timeline",
    });
  }

  // 5. Study plan nearing completion
  const nearingPlan = plansInScope.find((plan) => {
    const s = getPlanProgressSummary(plan);
    return s.progressPercent >= 75 && s.progressPercent < 100 && s.remainingTopics > 0;
  });
  if (nearingPlan) {
    const s = getPlanProgressSummary(nearingPlan);
    insights.push({
      id: `nearing-${nearingPlan.id}`,
      severity: "positive",
      title: `${nearingPlan.suite.subject} is ${s.progressPercent}% complete`,
      explanation: `Only ${s.remainingTopics} topic${s.remainingTopics === 1 ? "" : "s"} left to finish this study plan.`,
      supportingMetric: `${s.completedTopics}/${s.totalTopics} topics completed`,
      actionLabel: "Continue study plan",
      actionPlanId: nearingPlan.id,
      actionTab: "timeline",
    });
  } else {
    // 6. Study plan with many pending topics
    const pendingPlan = plansInScope.find((plan) => {
      const s = getPlanProgressSummary(plan);
      return s.remainingTopics >= 3 && s.progressPercent <= 35;
    });
    if (pendingPlan) {
      const s = getPlanProgressSummary(pendingPlan);
      insights.push({
        id: `pending-${pendingPlan.id}`,
        severity: "info",
        title: `${s.remainingTopics} pending topics in ${pendingPlan.suite.subject}`,
        explanation: "Work through the next pending topic in the timeline to build momentum.",
        supportingMetric: `${s.completedTopics}/${s.totalTopics} completed`,
        actionLabel: "Continue study plan",
        actionPlanId: pendingPlan.id,
        actionTab: "timeline",
      });
    }
  }

  return insights;
}
