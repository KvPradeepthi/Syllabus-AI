import { describe, expect, it, vi } from "vitest";
import {
  MAX_ACTIVITY_EVENTS,
  STORAGE_BACKUP_KEY,
  STORAGE_KEY,
  STORAGE_VERSION,
  addPlanToState,
  appendActivityEventInState,
  createDefaultProgress,
  createDefaultStoreState,
  deleteStudyMaterialInProgress,
  deleteTopicNoteInProgress,
  getTopicNoteKey,
  loadStoreState,
  parseStoreJson,
  recordFlashcardReviewInProgress,
  recordQuizAttemptInProgress,
  removeBookmarkByIdInProgress,
  removePlanFromState,
  saveStoreState,
  setActivePlanInState,
  setTopicNoteInProgress,
  setTopicStatusInProgress,
  toggleBookmarkInProgress,
  toggleTopicFlagInProgress,
  upsertStudyMaterialInProgress,
  upsertTopicNoteInProgress,
  type StorageAdapter,
} from "@/lib/storage";
import { getFlashcardBookmarkRef, getQuizBookmarkRef, getTopicBookmarkRef } from "@/lib/workspace";
import { MAX_QUIZ_HISTORY_PER_PLAN, scoreQuizAttempt } from "@/lib/quiz-engine";
import type { StudySuite } from "@/lib/types";

function makeSuite(subject: string): StudySuite {
  return {
    subject,
    modelUsed: "gemini-3.8-flash",
    timeline: [
      { order: 1, topic: `${subject} Intro`, summary: "Start here.", estimatedMinutes: 20 },
      { order: 2, topic: `${subject} Core`, summary: "Main concepts.", estimatedMinutes: 40 },
    ],
    flashcards: [
      { front: `${subject} Term 1`, back: "Definition 1" },
      { front: `${subject} Term 2`, back: "Definition 2" },
    ],
    quiz: [
      {
        question: `Question about ${subject}?`,
        options: ["A", "B", "C", "D"],
        correctIndex: 1,
        explanation: "B is right.",
      },
    ],
  };
}

function createMemoryAdapter(initial: Record<string, string> = {}): StorageAdapter & {
  store: Map<string, string>;
  setItemSpy: ReturnType<typeof vi.fn>;
} {
  const store = new Map<string, string>(Object.entries(initial));
  const setItemSpy = vi.fn((key: string, value: string) => {
    store.set(key, value);
  });
  return {
    store,
    setItemSpy,
    getItem: (key) => store.get(key) ?? null,
    setItem: setItemSpy,
    removeItem: (key) => {
      store.delete(key);
    },
  };
}

describe("storage persistence foundation", () => {
  it("saves and loads multiple study suites and preserves active selection", () => {
    const adapter = createMemoryAdapter();
    let state = createDefaultStoreState();

    const first = addPlanToState(state, makeSuite("Biology 101"), "2026-11-27T10:00:00.000Z");
    state = first.nextState;

    const second = addPlanToState(state, makeSuite("Chemistry 201"), "2026-11-27T11:00:00.000Z");
    state = second.nextState;

    expect(state.plans).toHaveLength(2);
    expect(state.activePlanId).toBe(second.createdPlan.id);

    state = setActivePlanInState(state, first.createdPlan.id);
    const saveResult = saveStoreState(state, adapter);
    expect(saveResult.ok).toBe(true);

    const loaded = loadStoreState(adapter);
    expect(loaded.recoveredFromError).toBe(false);
    expect(loaded.state.plans).toHaveLength(2);
    expect(loaded.state.activePlanId).toBe(first.createdPlan.id);
    expect(loaded.state.plans.map((p) => p.suite.subject)).toEqual([
      "Chemistry 201",
      "Biology 101",
    ]);
  });

  it("handles corrupted JSON and outdated schema versions safely", () => {
    const corrupted = parseStoreJson("{not valid json!!!");
    expect(corrupted.recoveredFromError).toBe(true);
    expect(corrupted.state).toEqual(createDefaultStoreState());

    const outdated = parseStoreJson(
      JSON.stringify({ version: STORAGE_VERSION + 99, plans: [{ id: "old" }] })
    );
    expect(outdated.recoveredFromError).toBe(true);
    expect(outdated.state.plans).toEqual([]);
  });

  it("drops invalid plan entries while preserving valid ones", () => {
    const validPlan = addPlanToState(
      createDefaultStoreState(),
      makeSuite("Physics"),
      "2026-11-27T10:00:00.000Z"
    ).createdPlan;

    const loaded = parseStoreJson(
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "missing-id",
        plans: [{ id: "broken-plan", suite: { subject: "" } }, validPlan],
      })
    );

    expect(loaded.recoveredFromError).toBe(true);
    expect(loaded.state.plans).toHaveLength(1);
    expect(loaded.state.plans[0].suite.subject).toBe("Physics");
    expect(loaded.state.activePlanId).toBe(validPlan.id);
  });

  it("updates activePlanId cleanly when deleting the active plan", () => {
    let state = createDefaultStoreState();
    const first = addPlanToState(state, makeSuite("History"));
    state = first.nextState;
    const second = addPlanToState(state, makeSuite("Economics"));
    state = second.nextState;

    const afterDelete = removePlanFromState(state, second.createdPlan.id);
    expect(afterDelete.plans).toHaveLength(1);
    expect(afterDelete.activePlanId).toBe(first.createdPlan.id);
  });

  it("skips redundant writes when serialized state has not changed", () => {
    const adapter = createMemoryAdapter();
    const { nextState } = addPlanToState(createDefaultStoreState(), makeSuite("Calculus"));

    const firstWrite = saveStoreState(nextState, adapter);
    expect(firstWrite.ok).toBe(true);
    expect(adapter.setItemSpy).toHaveBeenCalledTimes(1);

    const secondWrite = saveStoreState(nextState, adapter, firstWrite.serialized);
    expect(secondWrite.ok).toBe(true);
    expect(adapter.setItemSpy).toHaveBeenCalledTimes(1);
  });

  it("falls back safely when localStorage throws", () => {
    const throwingAdapter: StorageAdapter = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {},
    };

    const loaded = loadStoreState(throwingAdapter);
    expect(loaded.recoveredFromError).toBe(true);
    expect(loaded.state.plans).toEqual([]);

    const saved = saveStoreState(createDefaultStoreState(), throwingAdapter);
    expect(saved.ok).toBe(false);
    expect(saved.error).toContain("local storage");
    expect(STORAGE_KEY).toBe("syllabusai.store.v1");
  });

  it("handles topic status transitions, flags, notes, backward compatibility, and invalid topic orders", () => {
    let progress = createDefaultProgress();

    progress = setTopicStatusInProgress(progress, 1, "in_progress");
    expect(progress.inProgressTopicOrders).toEqual([1]);
    expect(progress.completedTopicOrders).toEqual([]);

    progress = setTopicStatusInProgress(progress, 1, "completed");
    expect(progress.completedTopicOrders).toEqual([1]);
    expect(progress.inProgressTopicOrders).toEqual([]);

    progress = setTopicStatusInProgress(progress, 1, "pending");
    expect(progress.completedTopicOrders).toEqual([]);

    progress = toggleTopicFlagInProgress(progress, 2, "revision");
    progress = toggleTopicFlagInProgress(progress, 2, "difficult");
    expect(progress.revisionTopicOrders).toEqual([2]);
    expect(progress.difficultTopicOrders).toEqual([2]);

    progress = setTopicNoteInProgress(progress, 2, "Review theorem proof");
    expect(progress.notes[getTopicNoteKey(2)]).toBe("Review theorem proof");

    // Simulate legacy Phase 3 stored plan missing new Phase 4 progress arrays + invalid order 999
    const legacyJson = JSON.stringify({
      version: STORAGE_VERSION,
      activePlanId: "legacy-1",
      plans: [
        {
          id: "legacy-1",
          createdAt: "2026-11-27T10:00:00.000Z",
          updatedAt: "2026-11-27T10:00:00.000Z",
          suite: makeSuite("Biology"),
          progress: {
            completedTopicOrders: [1, 999],
            masteredCardIndices: [0],
            quizResult: null,
            bookmarks: [],
            notes: { "topic:1": "Keep me" },
          },
        },
      ],
    });

    const parsed = parseStoreJson(legacyJson);
    expect(parsed.recoveredFromError).toBe(false);
    expect(parsed.state.plans[0].progress.completedTopicOrders).toEqual([1]);
    expect(parsed.state.plans[0].progress.inProgressTopicOrders).toEqual([]);
    expect(parsed.state.plans[0].progress.revisionTopicOrders).toEqual([]);
    expect(parsed.state.plans[0].progress.difficultTopicOrders).toEqual([]);
    expect(parsed.state.plans[0].progress.notes["topic:1"]).toBe("Keep me");
    // Legacy masteredCardIndices[0] is preserved as a mastered review record
    expect(parsed.state.plans[0].progress.flashcardReviews["0"]?.masteryStatus).toBe("mastered");
  });

  it("persists flashcard reviews and drops invalid or out-of-range review keys", () => {
    const t0 = new Date("2026-11-27T10:00:00.000Z");
    const t1 = new Date("2026-11-30T10:00:00.000Z");
    let progress = createDefaultProgress();

    progress = recordFlashcardReviewInProgress(progress, 0, "know_it", t0);
    expect(progress.flashcardReviews["0"].masteryStatus).toBe("learning");
    expect(progress.masteredCardIndices).toEqual([]);

    progress = recordFlashcardReviewInProgress(progress, 0, "know_it", t1);
    expect(progress.flashcardReviews["0"].masteryStatus).toBe("mastered");
    expect(progress.masteredCardIndices).toEqual([0]);

    const parsed = parseStoreJson(
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "p1",
        plans: [
          {
            id: "p1",
            createdAt: t0.toISOString(),
            updatedAt: t1.toISOString(),
            suite: makeSuite("Systems"),
            progress: {
              ...progress,
              flashcardReviews: {
                "0": progress.flashcardReviews["0"],
                "99": progress.flashcardReviews["0"],
                "1": { reviewCount: -5 },
              },
            },
          },
        ],
      })
    );

    expect(Object.keys(parsed.state.plans[0].progress.flashcardReviews)).toEqual(["0"]);
  });

  it("appends quiz attempts without overwriting, enforces history cap, and drops invalid attempt entries", () => {
    const suite = makeSuite("Security");
    let progress = createDefaultProgress();

    for (let i = 0; i < MAX_QUIZ_HISTORY_PER_PLAN + 5; i += 1) {
      const attempt = scoreQuizAttempt({
        id: `attempt-${i}`,
        questions: suite.quiz,
        questionIndices: [0],
        answers: [i % 2 === 0 ? 1 : 0],
        mode: "practice",
        completedAt: `2026-11-27T10:${String(i).padStart(2, "0")}:00.000Z`,
      });
      progress = recordQuizAttemptInProgress(progress, attempt);
    }

    expect(progress.quizHistory).toHaveLength(MAX_QUIZ_HISTORY_PER_PLAN);
    expect(progress.quizHistory[0].id).toBe(`attempt-${MAX_QUIZ_HISTORY_PER_PLAN + 4}`);
    expect(progress.quizResult?.score).toBe(progress.quizHistory[0].score);

    const parsed = parseStoreJson(
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "p1",
        plans: [
          {
            id: "p1",
            createdAt: "2026-11-27T10:00:00.000Z",
            updatedAt: "2026-11-27T10:00:00.000Z",
            suite,
            progress: {
              ...progress,
              quizHistory: [{ id: "corrupt" }, progress.quizHistory[0]],
            },
          },
        ],
      })
    );

    expect(parsed.state.plans[0].progress.quizHistory).toHaveLength(1);
    expect(parsed.state.plans[0].progress.quizHistory[0].id).toBe(progress.quizHistory[0].id);
  });

  it("tracks activity events, prevents duplicates, caps history, cleans up on plan delete, and stays backward compatible", () => {
    let state = createDefaultStoreState();
    const { nextState, createdPlan } = addPlanToState(state, makeSuite("Physics"));
    state = nextState;

    // Duplicate quiz_completed with same refKey is ignored
    state = appendActivityEventInState(state, {
      planId: createdPlan.id,
      type: "quiz_completed",
      refKey: "quiz:att-1",
      timestamp: "2026-11-27T10:00:00.000Z",
    });
    state = appendActivityEventInState(state, {
      planId: createdPlan.id,
      type: "quiz_completed",
      refKey: "quiz:att-1",
      timestamp: "2026-11-27T10:05:00.000Z",
    });
    expect(state.activityLog).toHaveLength(1);

    // Cap enforcement at MAX_ACTIVITY_EVENTS (500)
    for (let i = 0; i < MAX_ACTIVITY_EVENTS + 10; i += 1) {
      state = appendActivityEventInState(state, {
        planId: createdPlan.id,
        type: "flashcard_reviewed",
        refKey: `card:${i}`,
        timestamp: new Date(Date.UTC(2026, 10, 27, 12, 0, i * 2)).toISOString(),
      });
    }
    expect(state.activityLog).toHaveLength(MAX_ACTIVITY_EVENTS);

    // Deleting plan removes its activity events
    const afterDelete = removePlanFromState(state, createdPlan.id);
    expect(afterDelete.activityLog).toEqual([]);

    // Backward compatibility: legacy store without activityLog + invalid activity event
    const parsedLegacy = parseStoreJson(
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: createdPlan.id,
        plans: [createdPlan],
        activityLog: [
          {
            id: "bad-plan",
            planId: "nonexistent",
            type: "topic_completed",
            timestamp: "2026-11-27T10:00:00.000Z",
            refKey: "topic:1",
          },
        ],
      })
    );
    expect(parsedLegacy.state.activityLog).toEqual([]);
  });

  it("migrates legacy topic notes into structured topicNotes and handles Phase 8 CRUD cleanly", () => {
    const suite = makeSuite("Distributed Systems");
    const legacyPlan = {
      id: "plan-legacy",
      createdAt: "2026-11-26T10:00:00.000Z",
      updatedAt: "2026-11-26T10:00:00.000Z",
      suite,
      progress: {
        completedTopicOrders: [1],
        inProgressTopicOrders: [],
        revisionTopicOrders: [],
        notes: {
          "topic:1": "Legacy summary note",
        },
        bookmarks: [],
        flashcardReviews: {},
        quizHistory: [],
        lastActiveTab: "timeline",
      },
    };

    const parsed = parseStoreJson(
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "plan-legacy",
        preferences: { defaultTab: "timeline" },
        plans: [legacyPlan],
      })
    );
    expect(parsed.errorMessage).toBeNull();
    const migratedPlan = parsed.state.plans[0];
    expect(migratedPlan.progress.topicNotes).toHaveLength(1);
    expect(migratedPlan.progress.topicNotes[0]).toMatchObject({
      planId: "plan-legacy",
      topicOrder: 1,
      content: "Legacy summary note",
    });

    // Upsert additional note and delete one
    let p = upsertTopicNoteInProgress(migratedPlan.progress, migratedPlan.id, {
      topicOrder: 2,
      title: "Paxos notes",
      content: "Quorum intersection is key.",
    });
    expect(p.topicNotes).toHaveLength(2);
    expect(p.notes[getTopicNoteKey(2)]).toBe("Quorum intersection is key.");
    const addedNoteId = p.topicNotes.find((n) => n.topicOrder === 2)!.id;
    p = deleteTopicNoteInProgress(p, addedNoteId);
    expect(p.topicNotes).toHaveLength(1);
    expect(p.notes[getTopicNoteKey(2)]).toBeUndefined();

    // Bookmark toggle + duplicate prevention + removal by id
    const cardRef = getFlashcardBookmarkRef(suite.flashcards[0]);
    const topicToggle = toggleBookmarkInProgress(p, migratedPlan.id, {
      targetType: "topic",
      targetRef: getTopicBookmarkRef(1),
      title: suite.timeline[0].topic,
      topicOrder: 1,
    });
    expect(topicToggle.added).toBe(true);
    p = topicToggle.nextProgress;

    const cardToggle = toggleBookmarkInProgress(p, migratedPlan.id, {
      targetType: "flashcard",
      targetRef: cardRef,
      title: suite.flashcards[0].front,
      fallbackIndex: 0,
    });
    expect(cardToggle.added).toBe(true);
    p = cardToggle.nextProgress;

    const quizRef = getQuizBookmarkRef({
      question: "Sample",
      options: ["A", "B", "C", "D"],
      correctIndex: 0,
      explanation: "Exp",
    });
    const quizToggle = toggleBookmarkInProgress(p, migratedPlan.id, {
      targetType: "quiz",
      targetRef: quizRef,
      title: "Sample",
      fallbackIndex: 0,
    });
    expect(quizToggle.added).toBe(true);
    p = quizToggle.nextProgress;
    expect(p.bookmarkItems).toHaveLength(3);
    expect(p.bookmarks).toContain(cardRef);

    // Toggle off card bookmark
    const cardOff = toggleBookmarkInProgress(p, migratedPlan.id, {
      targetType: "flashcard",
      targetRef: cardRef,
      title: suite.flashcards[0].front,
    });
    expect(cardOff.added).toBe(false);
    p = cardOff.nextProgress;
    expect(p.bookmarks).not.toContain(cardRef);

    // Remove remaining by id
    p = removeBookmarkByIdInProgress(p, p.bookmarkItems[0].id);
    expect(p.bookmarkItems).toHaveLength(1);

    // Study materials CRUD + invalid URL rejection
    const beforeInvalid = p;
    p = upsertStudyMaterialInProgress(p, migratedPlan.id, {
      topicOrder: 1,
      title: "Unsafe",
      url: "javascript:alert(1)",
      description: "",
      category: "Other",
    });
    expect(p).toBe(beforeInvalid);

    p = upsertStudyMaterialInProgress(p, migratedPlan.id, {
      topicOrder: 1,
      title: "MIT 6.824 Notes",
      url: "https://pdos.csail.mit.edu/6.824/",
      description: "Lecture notes",
      category: "Documentation",
    });
    expect(p.materials).toHaveLength(1);
    const matId = p.materials[0].id;
    p = deleteStudyMaterialInProgress(p, matId);
    expect(p.materials).toHaveLength(0);

    // Deleting the plan removes everything cleanly
    const { nextState: withPlan, createdPlan } = addPlanToState(createDefaultStoreState(), suite);
    const deleted = removePlanFromState(withPlan, createdPlan.id);
    expect(deleted.plans).toHaveLength(0);
    expect(deleted.activePlanId).toBeNull();
  });

  it("recovers legacy unversioned plans, backs up corrupted raw payloads, repairs invalid dates/orders, and deduplicates materials", () => {
    const suite = makeSuite("Operating Systems");
    suite.timeline.push({
      order: 1, // duplicate order collision
      topic: "Operating Systems Concurrency",
      summary: "Locks and semaphores.",
      estimatedMinutes: 30,
    });

    const legacyPayload = JSON.stringify({
      version: 0,
      plans: [
        {
          id: "plan-v0",
          createdAt: "not-a-date",
          updatedAt: "also-bad",
          suite,
          progress: {
            completedTopicOrders: [1],
            bookmarks: ["topic:1"],
            quizResult: { score: 1, total: 1, completedAt: "invalid-date" },
          },
        },
      ],
    });

    const parsedV0 = parseStoreJson(legacyPayload);
    expect(parsedV0.recoveredFromError).toBe(true);
    expect(parsedV0.state.plans).toHaveLength(1);
    const plan = parsedV0.state.plans[0];
    expect(Number.isNaN(Date.parse(plan.createdAt))).toBe(false);
    expect(Number.isNaN(Date.parse(plan.updatedAt))).toBe(false);
    expect(new Set(plan.suite.timeline.map((t) => t.order)).size).toBe(3);
    expect(plan.progress.quizResult).toBeNull();
    expect(plan.progress.bookmarkItems).toHaveLength(1);

    // Corrupted unparseable payload gets preserved in backup key
    const adapter = createMemoryAdapter({ [STORAGE_KEY]: "{corrupt-json!!!" });
    const loadedCorrupt = loadStoreState(adapter);
    expect(loadedCorrupt.recoveredFromError).toBe(true);
    expect(adapter.store.get(STORAGE_BACKUP_KEY)).toBe("{corrupt-json!!!");

    // Deduplicate identical (url, topicOrder) material entries on create
    let p = upsertStudyMaterialInProgress(plan.progress, plan.id, {
      topicOrder: 1,
      title: "Initial Title",
      url: "https://ostep.org/",
      description: "First",
      category: "Book" as never,
    });
    p = upsertStudyMaterialInProgress(p, plan.id, {
      topicOrder: 1,
      title: "Updated Title",
      url: "https://ostep.org/",
      description: "Updated",
      category: "Documentation",
    });
    expect(p.materials).toHaveLength(1);
    expect(p.materials[0].title).toBe("Updated Title");
  });
});
