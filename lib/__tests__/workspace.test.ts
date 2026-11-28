import { describe, expect, it } from "vitest";
import {
  getFlashcardBookmarkRef,
  getQuizBookmarkRef,
  getTopicBookmarkRef,
  hashContent,
  recoverBookmarkRecordFromRef,
  resolveFlashcardIndexFromBookmark,
  resolveQuizIndexFromBookmark,
  resolveTopicOrderFromBookmark,
  sanitizeBookmarkRecord,
  sanitizeStudyMaterialRecord,
  sanitizeTopicNoteRecord,
  validateResourceUrl,
  type BookmarkRecord,
} from "@/lib/workspace";
import type { Flashcard, QuizQuestion, StudySuite, TimelineItem } from "@/lib/types";

const sampleTimeline: TimelineItem[] = [
  { order: 1, topic: "Process Scheduling", summary: "CPU scheduling algorithms.", estimatedMinutes: 45 },
  { order: 2, topic: "Virtual Memory", summary: "Paging and page faults.", estimatedMinutes: 60 },
];

const sampleCards: Flashcard[] = [
  { front: "What is thrashing?", back: "Excessive paging activity." },
  { front: "What is a TLB?", back: "Translation Lookaside Buffer cache for page tables." },
  { front: "What is EDF?", back: "Earliest Deadline First scheduling." },
];

const sampleQuiz: QuizQuestion[] = [
  {
    question: "Which algorithm minimizes average waiting time?",
    options: ["FIFO", "SJF", "Round Robin", "Random"],
    correctIndex: 1,
    explanation: "Shortest Job First minimizes average waiting time.",
  },
  {
    question: "What translates virtual addresses to physical addresses?",
    options: ["MMU", "ALU", "DMA", "IRQ"],
    correctIndex: 0,
    explanation: "The Memory Management Unit performs address translation.",
  },
];

const sampleSuite: StudySuite = {
  subject: "Operating Systems",
  timeline: sampleTimeline,
  flashcards: sampleCards,
  quiz: sampleQuiz,
};

describe("workspace utilities", () => {
  it("normalizes whitespace and casing in hashContent", () => {
    expect(hashContent("  What is   a TLB? ")).toBe(hashContent("what is a tlb?"));
    expect(hashContent("Topic A")).not.toBe(hashContent("Topic B"));
  });

  it("resolves flashcard and quiz bookmarks stably even when items are reordered", () => {
    const card = sampleCards[1];
    const bookmark: BookmarkRecord = {
      id: "bm-card-1",
      planId: "plan-1",
      targetType: "flashcard",
      targetRef: getFlashcardBookmarkRef(card),
      title: card.front,
      fallbackIndex: 1,
      createdAt: "2026-11-27T10:00:00.000Z",
    };

    const reorderedCards = [sampleCards[2], sampleCards[0], sampleCards[1]];
    expect(resolveFlashcardIndexFromBookmark(bookmark, reorderedCards)).toBe(2);

    const question = sampleQuiz[0];
    const quizBookmark: BookmarkRecord = {
      id: "bm-quiz-1",
      planId: "plan-1",
      targetType: "quiz",
      targetRef: getQuizBookmarkRef(question),
      title: question.question,
      fallbackIndex: 0,
      createdAt: "2026-11-27T10:00:00.000Z",
    };

    const reorderedQuiz = [sampleQuiz[1], sampleQuiz[0]];
    expect(resolveQuizIndexFromBookmark(quizBookmark, reorderedQuiz)).toBe(1);
  });

  it("resolves topic bookmarks via topicOrder or targetRef", () => {
    const bmByOrder: BookmarkRecord = {
      id: "bm-topic-1",
      planId: "plan-1",
      targetType: "topic",
      targetRef: getTopicBookmarkRef(2),
      title: "Virtual Memory",
      topicOrder: 2,
      createdAt: "2026-11-27T10:00:00.000Z",
    };
    expect(resolveTopicOrderFromBookmark(bmByOrder, sampleTimeline)).toBe(2);

    const bmMissingTopic: BookmarkRecord = {
      ...bmByOrder,
      topicOrder: 99,
      targetRef: "topic:99",
    };
    expect(resolveTopicOrderFromBookmark(bmMissingTopic, sampleTimeline)).toBeNull();
  });

  it("validates resource URLs strictly to http and https", () => {
    expect(validateResourceUrl("https://cs.stanford.edu/notes").ok).toBe(true);
    expect(validateResourceUrl("  http://example.com/path?a=1 ").ok).toBe(true);

    const jsProto = validateResourceUrl("javascript:alert(1)");
    expect(jsProto.ok).toBe(false);

    const dataProto = validateResourceUrl("data:text/html,<h1>x</h1>");
    expect(dataProto.ok).toBe(false);

    const bare = validateResourceUrl("not a url");
    expect(bare.ok).toBe(false);

    const empty = validateResourceUrl("   ");
    expect(empty.ok).toBe(false);

    const fileProto = validateResourceUrl("file:///etc/passwd");
    expect(fileProto.ok).toBe(false);

    const creds = validateResourceUrl("https://user:secret@example.com/notes");
    expect(creds.ok).toBe(false);
  });

  it("recovers structured bookmark records from legacy reference strings", () => {
    const recoveredTopic = recoverBookmarkRecordFromRef(
      "topic:2",
      "plan-1",
      sampleSuite,
      "2026-11-28T00:00:00.000Z"
    );
    expect(recoveredTopic).toMatchObject({
      targetType: "topic",
      topicOrder: 2,
      title: "Virtual Memory",
    });

    const recoveredCard = recoverBookmarkRecordFromRef(
      getFlashcardBookmarkRef(sampleCards[1]),
      "plan-1",
      sampleSuite,
      "2026-11-28T00:00:00.000Z"
    );
    expect(recoveredCard).toMatchObject({
      targetType: "flashcard",
      title: sampleCards[1].front,
      fallbackIndex: 1,
    });
  });

  it("sanitizes topic note, bookmark, and material records safely", () => {
    const validOrders = new Set([1, 2]);

    expect(
      sanitizeTopicNoteRecord(
        {
          id: "note-1",
          planId: "other-plan",
          topicOrder: 1,
          title: "Key formula",
          content: "Wait time = turnaround - burst",
          createdAt: "bad-date",
          updatedAt: "2026-11-27T11:00:00.000Z",
        },
        "plan-1",
        validOrders
      )
    ).toMatchObject({
      id: "note-1",
      planId: "plan-1",
      topicOrder: 1,
      title: "Key formula",
    });

    expect(
      sanitizeTopicNoteRecord(
        { id: "note-bad", topicOrder: 99, title: "x", content: "y" },
        "plan-1",
        validOrders
      )
    ).toBeNull();

    expect(
      sanitizeTopicNoteRecord(
        { id: "note-empty", topicOrder: 1, title: "  ", content: "  " },
        "plan-1",
        validOrders
      )
    ).toBeNull();

    expect(
      sanitizeBookmarkRecord(
        {
          id: "bm-valid",
          targetType: "flashcard",
          targetRef: getFlashcardBookmarkRef(sampleCards[0]),
          title: sampleCards[0].front,
        },
        "plan-1",
        sampleSuite
      )
    ).toMatchObject({
      id: "bm-valid",
      planId: "plan-1",
      targetType: "flashcard",
    });

    expect(
      sanitizeBookmarkRecord(
        {
          id: "bm-orphan",
          targetType: "flashcard",
          targetRef: "flashcard:nonexistent",
          title: "Ghost card",
        },
        "plan-1",
        sampleSuite
      )
    ).toBeNull();

    expect(
      sanitizeStudyMaterialRecord(
        {
          id: "mat-xss",
          topicOrder: 1,
          title: "Bad link",
          url: "javascript:void(0)",
          description: "desc",
          category: "Article",
        },
        "plan-1",
        validOrders
      )
    ).toBeNull();

    expect(
      sanitizeStudyMaterialRecord(
        {
          id: "mat-ok",
          topicOrder: 999,
          title: "OSTEP Chapter",
          url: "https://pages.cs.wisc.edu/~remzi/OSTEP/",
          description: "Free textbook",
          category: "UnknownCategory",
        },
        "plan-1",
        validOrders
      )
    ).toMatchObject({
      id: "mat-ok",
      planId: "plan-1",
      topicOrder: null,
      category: "Other",
      url: "https://pages.cs.wisc.edu/~remzi/OSTEP/",
    });
  });
});
