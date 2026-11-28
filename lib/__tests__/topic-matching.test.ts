import { describe, expect, it } from "vitest";
import { getPeriodProgress } from "@/lib/dashboard-metrics";
import { findRelatedStudyItems } from "@/lib/topic-matching";
import type { Flashcard, QuizQuestion, TimelineItem } from "@/lib/types";

describe("topic-matching and period progress", () => {
  it("matches related flashcards and quiz questions by topic keywords", () => {
    const item: TimelineItem = {
      order: 1,
      topic: "Raft Consensus Algorithm",
      summary: "Leader election and log replication across nodes.",
      estimatedMinutes: 45,
    };

    const flashcards: Flashcard[] = [
      { front: "Raft Leader Election", back: "Uses randomized election timeouts." },
      { front: "TCP Handshake", back: "SYN, SYN-ACK, ACK." },
    ];

    const quiz: QuizQuestion[] = [
      {
        question: "How does Raft replicate logs?",
        options: ["AppendEntries RPC", "Broadcast UDP", "Shared RAM", "Lockstep clock"],
        correctIndex: 0,
        explanation: "The leader sends AppendEntries RPCs.",
      },
      {
        question: "What layer is HTTP?",
        options: ["Application", "Network", "Link", "Physical"],
        correctIndex: 0,
        explanation: "HTTP is an application-layer protocol.",
      },
    ];

    const related = findRelatedStudyItems(item, flashcards, quiz);
    expect(related.flashcards).toHaveLength(1);
    expect(related.flashcards[0].index).toBe(0);
    expect(related.quizQuestions).toHaveLength(1);
    expect(related.quizQuestions[0].index).toBe(0);
  });

  it("extracts Day/Week progress only when explicit period markers exist", () => {
    const plainItems: TimelineItem[] = [
      { order: 1, topic: "Arrays", summary: "Contiguous memory.", estimatedMinutes: 20 },
      { order: 2, topic: "Linked Lists", summary: "Pointer nodes.", estimatedMinutes: 25 },
    ];
    expect(getPeriodProgress(plainItems, [1])).toEqual([]);

    const weeklyItems: TimelineItem[] = [
      { order: 1, topic: "Week 1: Limits", summary: "Epsilon-delta.", estimatedMinutes: 30 },
      { order: 2, topic: "Week 1: Continuity", summary: "IVT.", estimatedMinutes: 30 },
      { order: 3, topic: "Week 2: Derivatives", summary: "Chain rule.", estimatedMinutes: 40 },
    ];
    expect(getPeriodProgress(weeklyItems, [1, 3])).toEqual([
      { label: "Week 1", totalTopics: 2, completedTopics: 1, percent: 50 },
      { label: "Week 2", totalTopics: 1, completedTopics: 1, percent: 100 },
    ]);
  });
});
