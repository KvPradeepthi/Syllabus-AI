import { describe, expect, it } from "vitest";
import {
  analyzeWeakTopics,
  buildActivityCalendar,
  computeStudyAnalytics,
  computeWeakTopicCoverage,
  generateStudyInsights,
  selectPlansInScope,
  toLocalDateKey,
} from "@/lib/analytics";
import { scoreQuizAttempt } from "@/lib/quiz-engine";
import { calculateNextReview } from "@/lib/spaced-repetition";
import { createDefaultProgress, type StoredStudyPlan, type StudyActivityEvent } from "@/lib/storage";

function makePlan(id: string, subject: string): StoredStudyPlan {
  return {
    id,
    createdAt: "2026-11-26T10:00:00.000Z",
    updatedAt: "2026-11-27T10:00:00.000Z",
    suite: {
      subject,
      timeline: [
        {
          order: 1,
          topic: "Raft Consensus",
          summary: "Leader election and log replication.",
          estimatedMinutes: 30,
        },
        {
          order: 2,
          topic: "Virtual Memory",
          summary: "Page tables and TLB caching.",
          estimatedMinutes: 40,
        },
      ],
      flashcards: [
        { front: "Raft Leader", back: "Coordinates log replication." },
        { front: "TLB Cache", back: "Caches page translations." },
      ],
      quiz: [
        {
          question: "What does Raft elect?",
          options: ["A leader", "A DNS server", "A compiler", "A router"],
          correctIndex: 0,
          explanation: "Raft elects a leader.",
        },
        {
          question: "What does a TLB cache?",
          options: ["Page translations", "Disk sectors", "TCP sockets", "Frames"],
          correctIndex: 0,
          explanation: "TLB caches page translations.",
        },
      ],
    },
    progress: createDefaultProgress(),
  };
}

describe("analytics engine", () => {
  it("aggregates genuine metrics across multiple plans and isolates individual scopes without double-counting", () => {
    const now = new Date(2026, 10, 27, 12, 0, 0);
    const planA = makePlan("plan-a", "Systems");
    planA.progress.completedTopicOrders = [1];
    const card0a = calculateNextReview(undefined, "know_it", now);
    planA.progress.flashcardReviews["0"] = calculateNextReview(card0a, "know_it", now); // mastered, not due
    planA.progress.quizHistory = [
      scoreQuizAttempt({
        id: "q-a2",
        questions: planA.suite.quiz,
        questionIndices: [0, 1],
        answers: [0, 0],
        mode: "practice",
        completedAt: "2026-11-27T11:00:00.000Z",
      }),
      scoreQuizAttempt({
        id: "q-a1",
        questions: planA.suite.quiz,
        questionIndices: [0, 1],
        answers: [1, 1],
        mode: "practice",
        completedAt: "2026-11-27T09:00:00.000Z",
      }),
    ];

    const planB = makePlan("plan-b", "Operating Systems");
    planB.progress.completedTopicOrders = [1, 2];

    const globalAnalytics = computeStudyAnalytics([planA, planB], now);
    expect(globalAnalytics.totalPlans).toBe(2);
    expect(globalAnalytics.totalTopics).toBe(4);
    expect(globalAnalytics.completedTopics).toBe(3);
    expect(globalAnalytics.topicCompletionPercent).toBe(75);
    expect(globalAnalytics.totalFlashcards).toBe(4);
    expect(globalAnalytics.masteredFlashcards).toBe(1);
    expect(globalAnalytics.dueFlashcards).toBe(3);
    expect(globalAnalytics.reviewedFlashcards).toBe(1);
    expect(globalAnalytics.totalQuizAttempts).toBe(2);
    expect(globalAnalytics.latestQuizAccuracy).toBe(100);
    expect(globalAnalytics.bestQuizAccuracy).toBe(100);
    expect(globalAnalytics.averageQuizAccuracy).toBe(50);

    const singleScope = selectPlansInScope([planA, planB], "plan-b");
    const planBAnalytics = computeStudyAnalytics(singleScope, now);
    expect(planBAnalytics.totalPlans).toBe(1);
    expect(planBAnalytics.completedTopics).toBe(2);
    expect(planBAnalytics.totalQuizAttempts).toBe(0);
    expect(planBAnalytics.latestQuizAccuracy).toBeNull();
  });

  it("builds activity calendar respecting local calendar date boundaries and scope", () => {
    const planA = makePlan("plan-a", "Systems");
    const planB = makePlan("plan-b", "OS");

    const day1End = new Date(2026, 10, 26, 23, 55, 0);
    const day2Start = new Date(2026, 10, 27, 0, 5, 0);

    const events: StudyActivityEvent[] = [
      {
        id: "e1",
        planId: "plan-a",
        type: "topic_completed",
        timestamp: day1End.toISOString(),
        refKey: "topic:1",
      },
      {
        id: "e2",
        planId: "plan-a",
        type: "flashcard_reviewed",
        timestamp: day2Start.toISOString(),
        refKey: "card:0",
      },
      {
        id: "e3",
        planId: "plan-b",
        type: "quiz_completed",
        timestamp: day2Start.toISOString(),
        refKey: "quiz:1",
      },
    ];

    const calendarGlobal = buildActivityCalendar(events, [planA, planB], 7, day2Start);
    expect(calendarGlobal.totalEvents).toBe(3);

    const calendarA = buildActivityCalendar(events, [planA], 7, day2Start);
    expect(calendarA.totalEvents).toBe(2);
    expect(calendarA.activeDays).toBe(2);

    const day1Cell = calendarA.days.find((d) => d.dateKey === toLocalDateKey(day1End));
    const day2Cell = calendarA.days.find((d) => d.dateKey === toLocalDateKey(day2Start));
    expect(day1Cell?.topicsCompleted).toBe(1);
    expect(day2Cell?.flashcardsReviewed).toBe(1);
  });

  it("applies corroboration rules for weak-topic analysis and avoids single-miss false positives", () => {
    const plan = makePlan("plan-a", "Systems");
    // Single isolated quiz miss on Raft (topic 1), no difficult/revision flags or struggling cards -> NOT weak
    plan.progress.quizHistory = [
      scoreQuizAttempt({
        id: "att-1",
        questions: plan.suite.quiz,
        questionIndices: [0],
        answers: [1],
        mode: "practice",
        completedAt: "2026-11-27T10:00:00.000Z",
      }),
    ];

    expect(analyzeWeakTopics([plan])).toEqual([]);

    // Now corroborate with a difficult flag on topic 1 (or a second miss) -> qualifies!
    plan.progress.difficultTopicOrders = [1];
    const weak = analyzeWeakTopics([plan]);
    expect(weak).toHaveLength(1);
    expect(weak[0].topicTitle).toBe("Raft Consensus");
    expect(weak[0].reasons).toContain("1/1 quiz missed");
    expect(weak[0].reasons).toContain("Marked difficult");
  });

  it("generates transparent insights only when underlying data supports them", () => {
    const now = new Date(2026, 10, 27, 12, 0, 0);
    expect(generateStudyInsights(computeStudyAnalytics([], now), [], [])).toEqual([]);

    const plan = makePlan("plan-a", "Distributed Systems");
    plan.progress.completedTopicOrders = [1];
    plan.progress.difficultTopicOrders = [2];
    plan.progress.quizHistory = [
      scoreQuizAttempt({
        id: "att-2",
        questions: plan.suite.quiz,
        questionIndices: [0, 1],
        answers: [0, 0],
        mode: "practice",
        completedAt: "2026-11-27T11:00:00.000Z",
      }),
      scoreQuizAttempt({
        id: "att-1",
        questions: plan.suite.quiz,
        questionIndices: [0, 1],
        answers: [1, 1],
        mode: "practice",
        completedAt: "2026-11-27T09:00:00.000Z",
      }),
    ];

    const analytics = computeStudyAnalytics([plan], now);
    const weak = analyzeWeakTopics([plan]);
    const insights = generateStudyInsights(analytics, weak, [plan]);

    expect(insights.some((i) => i.id.startsWith("quiz-improved-"))).toBe(true);
    expect(insights.some((i) => i.id.startsWith("weak-topic-"))).toBe(true);
    expect(insights.some((i) => i.id.startsWith("due-cards-"))).toBe(true);
    expect(insights.some((i) => i.id.startsWith("difficult-"))).toBe(true);
  });

  it("calculates weak-topic quiz coverage distinguishing matched, unmatched, and unanswered questions", () => {
    const emptyPlan = makePlan("empty-p", "Empty");
    expect(computeWeakTopicCoverage([emptyPlan])).toEqual({
      attemptedQuestions: 0,
      matchedAttemptedQuestions: 0,
      unmatchedAttemptedQuestions: 0,
      unansweredQuestions: 0,
      coveragePercent: null,
    });

    const plan = makePlan("cov-p", "Systems");
    plan.suite.quiz.push({
      question: "Which general study habit improves retention?",
      options: ["Active recall", "Highlighting", "Cramming", "Skipping breaks"],
      correctIndex: 0,
      explanation: "Active recall strengthens memory.",
    });

    // Q0 matches Raft, Q1 matches TLB/Virtual Memory (answered), Q2 does NOT match any topic (answered),
    // plus one extra attempt where Q0 is unanswered (null).
    plan.progress.quizHistory = [
      scoreQuizAttempt({
        id: "att-1",
        questions: plan.suite.quiz,
        questionIndices: [0, 1, 2],
        answers: [0, 1, 0],
        mode: "practice",
        completedAt: "2026-11-27T10:00:00.000Z",
      }),
      scoreQuizAttempt({
        id: "att-2",
        questions: plan.suite.quiz,
        questionIndices: [0],
        answers: [null],
        mode: "exam",
        completedAt: "2026-11-27T11:00:00.000Z",
      }),
    ];

    expect(computeWeakTopicCoverage([plan])).toEqual({
      attemptedQuestions: 3,
      matchedAttemptedQuestions: 2,
      unmatchedAttemptedQuestions: 1,
      unansweredQuestions: 1,
      coveragePercent: 67,
    });
  });

  it("handles empty plans, offset timestamps, and future activity events without NaN or mis-sorting", () => {
    const now = new Date(2026, 10, 27, 12, 0, 0);
    const plan = makePlan("plan-edge", "Edge Case Systems");
    plan.suite.timeline = [];
    plan.suite.flashcards = [];
    plan.progress.quizHistory = [
      scoreQuizAttempt({
        id: "att-offset-early",
        questions: plan.suite.quiz,
        questionIndices: [0],
        answers: [1],
        mode: "practice",
        // UTC 09:00 == 14:30+05:30; still earlier than 10:00Z!
        completedAt: "2026-11-27T14:30:00+05:30",
      }),
      scoreQuizAttempt({
        id: "att-utc-later",
        questions: plan.suite.quiz,
        questionIndices: [0],
        answers: [0],
        mode: "practice",
        completedAt: "2026-11-27T10:00:00.000Z",
      }),
    ];

    const summary = computeStudyAnalytics([plan], now);
    expect(summary.topicCompletionPercent).toBe(0);
    expect(Number.isNaN(summary.topicCompletionPercent)).toBe(false);
    expect(summary.latestQuizAccuracy).toBe(100);
    expect(summary.quizTrendPoints.map((p) => p.attemptId)).toEqual([
      "att-offset-early",
      "att-utc-later",
    ]);

    // Future event far past window is excluded cleanly from past 14-day cells
    const calendar = buildActivityCalendar(
      [
        {
          id: "future-1",
          planId: "plan-edge",
          type: "topic_completed",
          timestamp: "2027-01-15T12:00:00.000Z",
          refKey: "topic:1",
        },
      ],
      [plan],
      14,
      now
    );
    expect(calendar.totalEvents).toBe(0);
  });
});
