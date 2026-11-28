import { describe, expect, it } from "vitest";
import {
  BACKUP_FORMAT,
  BACKUP_SCHEMA_VERSION,
  MAX_BACKUP_BYTES,
  createBackupEnvelope,
  getBackupFilename,
  serializeBackup,
  stripDangerousKeys,
  validateAndParseBackup,
} from "@/lib/backup";
import {
  STORAGE_VERSION,
  createDefaultProgress,
  createDefaultStoreState,
  type SyllabusStoreState,
} from "@/lib/storage";

function buildFullSampleState(): SyllabusStoreState {
  const progress = createDefaultProgress();
  progress.completedTopicOrders = [1];
  progress.inProgressTopicOrders = [2];
  progress.difficultTopicOrders = [2];
  progress.masteredCardIndices = [0];
  progress.notes = { "topic:1": "Legacy summary note" };
  progress.topicNotes = [
    {
      id: "note-1",
      planId: "plan-1",
      topicOrder: 1,
      title: "Processes vs Threads",
      content: "Threads share address space within a process.",
      createdAt: "2026-11-27T09:00:00.000Z",
      updatedAt: "2026-11-27T09:15:00.000Z",
    },
  ];
  progress.bookmarks = ["topic:1"];
  progress.bookmarkItems = [
    {
      id: "bm-1",
      planId: "plan-1",
      targetType: "topic",
      targetRef: "topic:1",
      topicOrder: 1,
      title: "Processes & Threads",
      subtitle: "Week 1",
      createdAt: "2026-11-27T09:10:00.000Z",
    },
    {
      id: "bm-2",
      planId: "plan-1",
      targetType: "flashcard",
      targetRef: "hash-card-1",
      fallbackIndex: 0,
      title: "Mutex",
      subtitle: "Mutual exclusion lock",
      createdAt: "2026-11-27T09:12:00.000Z",
    },
  ];
  progress.materials = [
    {
      id: "mat-1",
      planId: "plan-1",
      topicOrder: 1,
      title: "OSTEP Chapter 2",
      url: "https://pages.cs.wisc.edu/~remzi/OSTEP/",
      description: "Free OS textbook reference",
      category: "Article",
      createdAt: "2026-11-27T09:20:00.000Z",
      updatedAt: "2026-11-27T09:20:00.000Z",
    },
  ];
  progress.flashcardReviews = {
    "0": {
      reviewCount: 2,
      lastReviewedAt: "2026-11-27T09:30:00.000Z",
      nextReviewAt: "2026-11-30T09:30:00.000Z",
      intervalMinutes: 4320,
      consecutiveSuccesses: 2,
      masteryStatus: "learning",
      latestResponse: "know_it",
    },
  };
  progress.quizResult = {
    score: 1,
    total: 1,
    completedAt: "2026-11-27T09:40:00.000Z",
  };
  progress.quizHistory = [
    {
      id: "quiz-1",
      completedAt: "2026-11-27T09:40:00.000Z",
      mode: "practice",
      questionIndices: [0],
      answers: [0],
      score: 1,
      total: 1,
      correctCount: 1,
      incorrectCount: 0,
      unansweredCount: 0,
      accuracyPercent: 100,
      durationSeconds: 18,
      shuffled: false,
      weakTopics: [],
    },
  ];

  return {
    version: STORAGE_VERSION,
    activePlanId: "plan-1",
    preferences: { defaultTab: "flashcards" },
    activityLog: [
      {
        id: "act-1",
        type: "quiz_completed",
        planId: "plan-1",
        timestamp: "2026-11-27T09:40:00.000Z",
        refKey: "quiz-1",
      },
    ],
    plans: [
      {
        id: "plan-1",
        createdAt: "2026-11-27T08:00:00.000Z",
        updatedAt: "2026-11-27T09:40:00.000Z",
        suite: {
          subject: "Operating Systems",
          modelUsed: "gemini-2.5-flash",
          timeline: [
            {
              order: 1,
              topic: "Processes & Threads",
              summary: "Scheduling and concurrency basics.",
              estimatedMinutes: 45,
            },
            {
              order: 2,
              topic: "Deadlocks",
              summary: "Coffman conditions and avoidance.",
              estimatedMinutes: 35,
            },
          ],
          flashcards: [
            { front: "Mutex", back: "Mutual exclusion lock" },
          ],
          quiz: [
            {
              question: "What shares an address space within a single process?",
              options: ["Threads", "Virtual machines", "Sockets", "Containers"],
              correctIndex: 0,
              explanation: "Threads in the same process share virtual memory.",
            },
          ],
        },
        progress,
      },
    ],
  };
}

describe("backup export and validation", () => {
  it("generates dated backup filenames in syllabusai-backup-YYYY-MM-DD.json format", () => {
    expect(getBackupFilename(new Date(2026, 10, 5))).toBe("syllabusai-backup-2026-11-05.json");
  });

  it("exports complete persisted state and accurate metadata counts", () => {
    const state = buildFullSampleState();
    const fixedNow = new Date("2026-11-28T12:34:56.000Z");
    const envelope = createBackupEnvelope(state, fixedNow);

    expect(envelope.meta).toEqual({
      format: BACKUP_FORMAT,
      backupVersion: BACKUP_SCHEMA_VERSION,
      storageVersion: STORAGE_VERSION,
      exportedAt: "2026-11-28T12:34:56.000Z",
      appName: "SyllabusAI",
      counts: {
        plans: 1,
        topics: 2,
        flashcards: 1,
        quizQuestions: 1,
        notes: 1,
        bookmarks: 2,
        materials: 1,
        quizAttempts: 1,
        activityEvents: 1,
      },
    });
    expect(envelope.data.activePlanId).toBe("plan-1");
    expect(envelope.data.preferences.defaultTab).toBe("flashcards");
    expect(envelope.data.plans[0].progress.topicNotes).toHaveLength(1);
    expect(envelope.data.plans[0].progress.materials).toHaveLength(1);
    expect(envelope.data.plans[0].progress.flashcardReviews["0"].intervalMinutes).toBe(4320);
    expect(envelope.data.plans[0].progress.quizHistory).toHaveLength(1);
    expect(envelope.data.activityLog).toHaveLength(1);
  });

  it("round-trips empty and populated backups without data loss", () => {
    const emptyJson = serializeBackup(createDefaultStoreState());
    const emptyResult = validateAndParseBackup(emptyJson);
    expect(emptyResult.ok).toBe(true);
    if (emptyResult.ok) {
      expect(emptyResult.state.plans).toHaveLength(0);
      expect(emptyResult.meta.counts.plans).toBe(0);
    }

    const fullJson = serializeBackup(buildFullSampleState());
    const fullResult = validateAndParseBackup(fullJson);
    expect(fullResult.ok).toBe(true);
    if (fullResult.ok) {
      expect(fullResult.warning).toBeNull();
      expect(fullResult.state.plans[0].suite.subject).toBe("Operating Systems");
      expect(fullResult.state.plans[0].progress.completedTopicOrders).toEqual([1]);
      expect(fullResult.state.plans[0].progress.inProgressTopicOrders).toEqual([2]);
      expect(fullResult.state.plans[0].progress.bookmarkItems).toHaveLength(2);
      expect(fullResult.state.plans[0].progress.materials[0].url).toBe(
        "https://pages.cs.wisc.edu/~remzi/OSTEP/"
      );
      expect(fullResult.state.preferences.defaultTab).toBe("flashcards");
    }
  });

  it("strips dangerous prototype-pollution keys cleanly", () => {
    const cleaned = stripDangerousKeys(
      JSON.parse('{"safe":1,"__proto__":{"polluted":true},"constructor":{"x":2}}')
    ) as Record<string, unknown>;
    expect(cleaned.safe).toBe(1);
    expect(Object.prototype.hasOwnProperty.call(cleaned, "__proto__")).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(cleaned, "constructor")).toBe(false);
  });

  it("rejects empty files, invalid JSON, non-object roots, and oversized backups", () => {
    expect(validateAndParseBackup("")).toEqual({
      ok: false,
      error: "The selected backup file is empty.",
    });

    expect(validateAndParseBackup("   \n  ", 10)).toEqual({
      ok: false,
      error: "The selected backup file is empty.",
    });

    const oversized = validateAndParseBackup("{}", MAX_BACKUP_BYTES + 1);
    expect(oversized.ok).toBe(false);

    const badJson = validateAndParseBackup("{not valid json");
    expect(badJson.ok).toBe(false);

    const arrayRoot = validateAndParseBackup("[]");
    expect(arrayRoot.ok).toBe(false);
  });

  it("rejects wrong format, missing meta/data, and unsupported versions", () => {
    const base = createBackupEnvelope(buildFullSampleState());

    expect(
      validateAndParseBackup(JSON.stringify({ ...base, meta: { ...base.meta, format: "other" } }))
        .ok
    ).toBe(false);

    expect(validateAndParseBackup(JSON.stringify({ data: base.data })).ok).toBe(false);
    expect(validateAndParseBackup(JSON.stringify({ meta: base.meta })).ok).toBe(false);

    expect(
      validateAndParseBackup(
        JSON.stringify({ ...base, meta: { ...base.meta, backupVersion: 99 } })
      ).ok
    ).toBe(false);

    expect(
      validateAndParseBackup(
        JSON.stringify({ ...base, meta: { ...base.meta, storageVersion: 99 } })
      ).ok
    ).toBe(false);

    expect(
      validateAndParseBackup(
        JSON.stringify({ ...base, data: { ...base.data, version: 99 } })
      ).ok
    ).toBe(false);

    expect(
      validateAndParseBackup(
        JSON.stringify({ ...base, meta: { ...base.meta, exportedAt: "not-a-date" } })
      ).ok
    ).toBe(false);
  });

  it("rejects backups where plans is not an array or all plans are corrupted", () => {
    const base = createBackupEnvelope(buildFullSampleState());

    expect(
      validateAndParseBackup(
        JSON.stringify({ ...base, data: { ...base.data, plans: "oops" } })
      ).ok
    ).toBe(false);

    const allCorrupted = validateAndParseBackup(
      JSON.stringify({
        ...base,
        data: {
          ...base.data,
          plans: [{ id: "bad", suite: { subject: "" } }],
        },
      })
    );
    expect(allCorrupted.ok).toBe(false);
    if (!allCorrupted.ok) {
      expect(allCorrupted.error).toContain("no valid study plans");
    }
  });

  it("reconciles missing optional fields, skips partial invalid plans, and resolves dangling references", () => {
    const validState = buildFullSampleState();
    const rawEnvelope = {
      meta: {
        format: BACKUP_FORMAT,
        backupVersion: BACKUP_SCHEMA_VERSION,
        storageVersion: STORAGE_VERSION,
        exportedAt: "2026-11-28T10:00:00.000Z",
      },
      data: {
        version: STORAGE_VERSION,
        activePlanId: "missing-plan-id",
        plans: [
          validState.plans[0],
          { id: "broken-plan", suite: { subject: "" } },
        ],
        activityLog: [
          ...validState.activityLog,
          {
            id: "orphan-act",
            type: "topic_completed",
            planId: "missing-plan-id",
            timestamp: "2026-11-28T00:00:00.000Z",
            refKey: "topic:1",
          },
        ],
      },
    };

    const result = validateAndParseBackup(JSON.stringify(rawEnvelope));
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.skippedPlans).toBe(1);
      expect(result.warning).toContain("1 invalid or duplicate study plan");
      expect(result.state.plans).toHaveLength(1);
      expect(result.state.activePlanId).toBe("plan-1");
      expect(result.state.preferences.defaultTab).toBe("timeline");
      expect(result.state.activityLog.map((e) => e.id)).toEqual(["act-1"]);
    }
  });
});
