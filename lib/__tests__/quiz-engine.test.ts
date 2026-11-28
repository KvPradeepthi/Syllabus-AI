import { describe, expect, it } from "vitest";
import {
  computeQuizAnalytics,
  findReliableTopicForQuestion,
  formatDurationSeconds,
  sanitizeQuizAttemptRecord,
  scoreQuizAttempt,
} from "@/lib/quiz-engine";
import type { QuizQuestion, TimelineItem } from "@/lib/types";

const SAMPLE_TIMELINE: TimelineItem[] = [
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
    estimatedMinutes: 35,
  },
];

const SAMPLE_QUESTIONS: QuizQuestion[] = [
  {
    question: "What does Raft elect to coordinate log replication?",
    options: ["A single leader", "Random peers", "DNS resolver", "Static broker"],
    correctIndex: 0,
    explanation: "Raft elects one leader per term.",
  },
  {
    question: "Which hardware structure caches virtual-to-physical page translations?",
    options: ["ALU", "TLB", "DMA", "BIOS"],
    correctIndex: 1,
    explanation: "The Translation Lookaside Buffer speeds up address translation.",
  },
  {
    question: "Which general study habit helps retention?",
    options: ["Active recall", "Passive highlighting", "Cramming", "Skipping sleep"],
    correctIndex: 0,
    explanation: "",
  },
];

describe("quiz-engine", () => {
  it("scores correct, incorrect, and unanswered questions without counting unanswered as correct", () => {
    const attempt = scoreQuizAttempt({
      questions: SAMPLE_QUESTIONS,
      questionIndices: [0, 1, 2],
      answers: [0, 3, null],
      mode: "exam",
      timeline: SAMPLE_TIMELINE,
      durationSeconds: 75,
      completedAt: "2026-11-27T12:00:00.000Z",
    });

    expect(attempt.score).toBe(1);
    expect(attempt.total).toBe(3);
    expect(attempt.correctCount).toBe(1);
    expect(attempt.incorrectCount).toBe(1);
    expect(attempt.unansweredCount).toBe(1);
    expect(attempt.accuracyPercent).toBe(33);
    expect(attempt.durationSeconds).toBe(75);
    expect(attempt.weakTopics).toEqual([
      { topicOrder: 2, topicTitle: "Virtual Memory", missedCount: 1, totalCount: 1 },
    ]);
  });

  it("handles invalid option indices safely as unanswered", () => {
    const attempt = scoreQuizAttempt({
      questions: SAMPLE_QUESTIONS,
      questionIndices: [0, 1],
      answers: [99, -2],
      mode: "practice",
    });

    expect(attempt.correctCount).toBe(0);
    expect(attempt.incorrectCount).toBe(0);
    expect(attempt.unansweredCount).toBe(2);
    expect(attempt.answers).toEqual([null, null]);
  });

  it("does not falsely associate unrelated questions with timeline topics", () => {
    expect(findReliableTopicForQuestion(0, SAMPLE_TIMELINE, SAMPLE_QUESTIONS)?.order).toBe(1);
    expect(findReliableTopicForQuestion(2, SAMPLE_TIMELINE, SAMPLE_QUESTIONS)).toBeNull();
  });

  it("computes analytics without fabricating trends on single attempts", () => {
    expect(computeQuizAnalytics([])).toBeNull();

    const a1 = scoreQuizAttempt({
      id: "att-1",
      questions: SAMPLE_QUESTIONS,
      questionIndices: [0, 1],
      answers: [0, 0],
      mode: "practice",
      timeline: SAMPLE_TIMELINE,
      completedAt: "2026-11-27T10:00:00.000Z",
    });

    const singleAnalytics = computeQuizAnalytics([a1]);
    expect(singleAnalytics?.totalAttempts).toBe(1);
    expect(singleAnalytics?.latestAccuracy).toBe(50);
    expect(singleAnalytics?.accuracyTrend).toBeNull();

    const a2 = scoreQuizAttempt({
      id: "att-2",
      questions: SAMPLE_QUESTIONS,
      questionIndices: [0, 1],
      answers: [0, 1],
      mode: "exam",
      timeline: SAMPLE_TIMELINE,
      completedAt: "2026-11-27T11:00:00.000Z",
    });

    const multiAnalytics = computeQuizAnalytics([a2, a1]);
    expect(multiAnalytics?.totalAttempts).toBe(2);
    expect(multiAnalytics?.bestAccuracy).toBe(100);
    expect(multiAnalytics?.averageAccuracy).toBe(75);
    expect(multiAnalytics?.accuracyTrend).toEqual({
      deltaPercent: 50,
      direction: "improving",
      recentAccuracies: [50, 100],
    });
    expect(multiAnalytics?.weakTopics).toHaveLength(1);
    expect(multiAnalytics?.weakTopics[0].topicTitle).toBe("Virtual Memory");
  });

  it("sanitizes corrupted attempt records and formats durations", () => {
    expect(sanitizeQuizAttemptRecord(null, 3)).toBeNull();
    expect(
      sanitizeQuizAttemptRecord(
        {
          id: "x",
          completedAt: "2026-11-27T10:00:00.000Z",
          mode: "practice",
          questionIndices: [0, 99],
          answers: [0, 1],
          score: 1,
          correctCount: 1,
          incorrectCount: 1,
          unansweredCount: 0,
        },
        3
      )
    ).toBeNull();

    expect(formatDurationSeconds(45)).toBe("45s");
    expect(formatDurationSeconds(125)).toBe("2m 5s");
    expect(formatDurationSeconds(-1)).toBeNull();
  });
});
