import { validateStudySuite } from "@/lib/gemini-config";
import {
  MAX_QUIZ_HISTORY_PER_PLAN,
  sanitizeQuizAttemptRecord,
  type QuizAttemptRecord,
} from "@/lib/quiz-engine";
import {
  MINUTES_PER_DAY,
  calculateNextReview,
  sanitizeCardReviewRecord,
  type FlashcardResponse,
  type FlashcardReviewRecord,
} from "@/lib/spaced-repetition";
import {
  createRecordId,
  recoverBookmarkRecordFromRef,
  sanitizeBookmarkRecord,
  sanitizeStudyMaterialRecord,
  sanitizeTopicNoteRecord,
  validateResourceUrl,
  type BookmarkRecord,
  type BookmarkTargetType,
  type MaterialCategory,
  type StudyMaterialRecord,
  type TopicNoteRecord,
} from "@/lib/workspace";
import type { StudySuite } from "@/lib/types";

export const STORAGE_KEY = "syllabusai.store.v1";
export const STORAGE_BACKUP_KEY = "syllabusai.store.v1.recovery_backup";
export const STORAGE_VERSION = 1;
export const MAX_ACTIVITY_EVENTS = 500;

export type StudyTab = "timeline" | "flashcards" | "quiz";
export type TopicStatus = "pending" | "in_progress" | "completed";
export type TopicFlag = "difficult" | "revision";
export type StudyActivityType = "topic_completed" | "flashcard_reviewed" | "quiz_completed";

export type StudyActivityEvent = {
  id: string;
  planId: string;
  type: StudyActivityType;
  timestamp: string;
  refKey: string;
};

export type StoredQuizResult = {
  score: number;
  total: number;
  completedAt: string;
};

export type StudyPlanProgress = {
  completedTopicOrders: number[];
  inProgressTopicOrders: number[];
  difficultTopicOrders: number[];
  revisionTopicOrders: number[];
  masteredCardIndices: number[];
  flashcardReviews: Record<string, FlashcardReviewRecord>;
  quizResult: StoredQuizResult | null;
  quizHistory: QuizAttemptRecord[];
  bookmarks: string[];
  bookmarkItems: BookmarkRecord[];
  notes: Record<string, string>;
  topicNotes: TopicNoteRecord[];
  materials: StudyMaterialRecord[];
};

export type StoredStudyPlan = {
  id: string;
  createdAt: string;
  updatedAt: string;
  suite: StudySuite;
  progress: StudyPlanProgress;
};

export type UserPreferences = {
  defaultTab: StudyTab;
};

export type SyllabusStoreState = {
  version: number;
  activePlanId: string | null;
  plans: StoredStudyPlan[];
  preferences: UserPreferences;
  activityLog: StudyActivityEvent[];
};

export type StorageLoadResult = {
  state: SyllabusStoreState;
  recoveredFromError: boolean;
  errorMessage: string | null;
};

export type StorageAdapter = {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
  removeItem: (key: string) => void;
};

export function createDefaultProgress(): StudyPlanProgress {
  return {
    completedTopicOrders: [],
    inProgressTopicOrders: [],
    difficultTopicOrders: [],
    revisionTopicOrders: [],
    masteredCardIndices: [],
    flashcardReviews: {},
    quizResult: null,
    quizHistory: [],
    bookmarks: [],
    bookmarkItems: [],
    notes: {},
    topicNotes: [],
    materials: [],
  };
}

export function createDefaultStoreState(): SyllabusStoreState {
  return {
    version: STORAGE_VERSION,
    activePlanId: null,
    plans: [],
    preferences: {
      defaultTab: "timeline",
    },
    activityLog: [],
  };
}

export function getTopicNoteKey(order: number): string {
  return `topic:${order}`;
}

function getDefaultStorageAdapter(): StorageAdapter | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function createPlanId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `plan-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function sanitizeNumberArray(value: unknown, predicate?: (n: number) => boolean): number[] {
  if (!Array.isArray(value)) return [];
  const unique = new Set<number>();
  for (const item of value) {
    if (typeof item === "number" && Number.isInteger(item) && (!predicate || predicate(item))) {
      unique.add(item);
    }
  }
  return Array.from(unique);
}

function sanitizeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const unique = new Set<string>();
  for (const item of value) {
    if (typeof item === "string" && item.trim()) {
      unique.add(item);
    }
  }
  return Array.from(unique);
}

function sanitizeNotes(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, string> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    if (typeof val === "string") {
      result[key] = val;
    }
  }
  return result;
}

function sanitizeQuizResult(value: unknown): StoredQuizResult | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (
    typeof record.score === "number" &&
    Number.isInteger(record.score) &&
    record.score >= 0 &&
    typeof record.total === "number" &&
    Number.isInteger(record.total) &&
    record.total > 0 &&
    record.score <= record.total &&
    typeof record.completedAt === "string" &&
    !Number.isNaN(Date.parse(record.completedAt))
  ) {
    return {
      score: record.score,
      total: record.total,
      completedAt: record.completedAt,
    };
  }
  return null;
}

function sanitizeFlashcardReviews(
  value: unknown,
  cardCount: number,
  legacyMasteredIndices: readonly number[]
): Record<string, FlashcardReviewRecord> {
  const reviews: Record<string, FlashcardReviewRecord> = {};

  if (value && typeof value === "object" && !Array.isArray(value)) {
    for (const [key, rawRecord] of Object.entries(value as Record<string, unknown>)) {
      if (!/^\d+$/.test(key)) continue;
      const idx = Number(key);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cardCount) continue;
      const clean = sanitizeCardReviewRecord(rawRecord);
      if (clean) {
        reviews[key] = clean;
      }
    }
  }

  for (const idx of legacyMasteredIndices) {
    const key = String(idx);
    if (!reviews[key]) {
      reviews[key] = {
        reviewCount: 2,
        lastReviewedAt: null,
        nextReviewAt: null,
        intervalMinutes: 6 * MINUTES_PER_DAY,
        consecutiveSuccesses: 2,
        masteryStatus: "mastered",
        latestResponse: "know_it",
      };
    }
  }

  return reviews;
}

function sanitizeProgress(
  value: unknown,
  suite: StudySuite,
  planId: string = "",
  fallbackTimestamp: string = new Date().toISOString()
): StudyPlanProgress {
  if (!value || typeof value !== "object") {
    return createDefaultProgress();
  }
  const record = value as Record<string, unknown>;
  const validOrders = new Set(suite.timeline.map((item) => item.order));
  const completedTopicOrders = sanitizeNumberArray(
    record.completedTopicOrders,
    (n) => validOrders.has(n)
  );
  const completedSet = new Set(completedTopicOrders);

  const legacyMastered = sanitizeNumberArray(
    record.masteredCardIndices,
    (n) => n >= 0 && n < suite.flashcards.length
  );
  const flashcardReviews = sanitizeFlashcardReviews(
    record.flashcardReviews,
    suite.flashcards.length,
    legacyMastered
  );
  const masteredCardIndices = Object.entries(flashcardReviews)
    .filter(([, rev]) => rev.masteryStatus === "mastered")
    .map(([key]) => Number(key))
    .sort((a, b) => a - b);

  const quizHistory: QuizAttemptRecord[] = [];
  if (Array.isArray(record.quizHistory)) {
    const seenAttemptIds = new Set<string>();
    for (const rawAttempt of record.quizHistory) {
      const clean = sanitizeQuizAttemptRecord(rawAttempt, suite.quiz.length);
      if (clean && !seenAttemptIds.has(clean.id)) {
        seenAttemptIds.add(clean.id);
        quizHistory.push(clean);
      }
      if (quizHistory.length >= MAX_QUIZ_HISTORY_PER_PLAN) break;
    }
  }

  const legacyNotes = sanitizeNotes(record.notes);
  const topicNotes: TopicNoteRecord[] = [];
  const seenNoteIds = new Set<string>();
  const ordersWithNotes = new Set<number>();

  if (Array.isArray(record.topicNotes)) {
    for (const rawNote of record.topicNotes) {
      const clean = sanitizeTopicNoteRecord(rawNote, planId, validOrders);
      if (clean && !seenNoteIds.has(clean.id)) {
        seenNoteIds.add(clean.id);
        topicNotes.push(clean);
        ordersWithNotes.add(clean.topicOrder);
      }
    }
  }

  // Backward-compatible migration of Phase 4 legacy `notes["topic:<order>"]` strings
  for (const [key, content] of Object.entries(legacyNotes)) {
    const match = key.match(/^topic:(-?\d+)$/);
    if (!match || !content.trim()) continue;
    const order = Number(match[1]);
    if (!validOrders.has(order) || ordersWithNotes.has(order)) continue;
    const matchedTopic = suite.timeline.find((t) => t.order === order);
    const id = `legacy-topic-${order}`;
    if (!seenNoteIds.has(id)) {
      seenNoteIds.add(id);
      topicNotes.push({
        id,
        planId,
        topicOrder: order,
        title: matchedTopic ? matchedTopic.topic : `Topic ${order}`,
        content,
        createdAt: fallbackTimestamp,
        updatedAt: fallbackTimestamp,
      });
      ordersWithNotes.add(order);
    }
  }

  const bookmarkItems: BookmarkRecord[] = [];
  const seenBookmarkKeys = new Set<string>();
  if (Array.isArray(record.bookmarkItems)) {
    for (const rawBookmark of record.bookmarkItems) {
      const clean = sanitizeBookmarkRecord(rawBookmark, planId, suite);
      if (!clean) continue;
      const dedupeKey = `${clean.targetType}:${clean.targetRef}`;
      if (!seenBookmarkKeys.has(dedupeKey)) {
        seenBookmarkKeys.add(dedupeKey);
        bookmarkItems.push(clean);
      }
    }
  }

  const legacyBookmarkRefs = sanitizeStringArray(record.bookmarks);
  for (const legacyRef of legacyBookmarkRefs) {
    const recovered = recoverBookmarkRecordFromRef(legacyRef, planId, suite, fallbackTimestamp);
    if (!recovered) continue;
    const dedupeKey = `${recovered.targetType}:${recovered.targetRef}`;
    if (!seenBookmarkKeys.has(dedupeKey)) {
      seenBookmarkKeys.add(dedupeKey);
      bookmarkItems.push(recovered);
    }
  }

  const syncedBookmarks = bookmarkItems.map((b) => b.targetRef);

  const materials: StudyMaterialRecord[] = [];
  const seenMaterialIds = new Set<string>();
  if (Array.isArray(record.materials)) {
    for (const rawMaterial of record.materials) {
      const clean = sanitizeStudyMaterialRecord(rawMaterial, planId, validOrders);
      if (clean && !seenMaterialIds.has(clean.id)) {
        seenMaterialIds.add(clean.id);
        materials.push(clean);
      }
    }
  }

  return {
    completedTopicOrders,
    inProgressTopicOrders: sanitizeNumberArray(
      record.inProgressTopicOrders,
      (n) => validOrders.has(n) && !completedSet.has(n)
    ),
    difficultTopicOrders: sanitizeNumberArray(
      record.difficultTopicOrders,
      (n) => validOrders.has(n)
    ),
    revisionTopicOrders: sanitizeNumberArray(
      record.revisionTopicOrders,
      (n) => validOrders.has(n)
    ),
    masteredCardIndices,
    flashcardReviews,
    quizResult: sanitizeQuizResult(record.quizResult),
    quizHistory,
    bookmarks: syncedBookmarks,
    bookmarkItems,
    notes: legacyNotes,
    topicNotes,
    materials,
  };
}

function sanitizePlan(value: unknown): StoredStudyPlan | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;

  if (typeof record.id !== "string" || !record.id.trim()) return null;
  if (!validateStudySuite(record.suite)) return null;

  const modelUsed =
    typeof (record.suite as { modelUsed?: unknown }).modelUsed === "string"
      ? (record.suite as { modelUsed: string }).modelUsed
      : undefined;

  const rawTimeline = record.suite.timeline;
  const seenOrders = new Set<number>();
  let nextFallbackOrder =
    rawTimeline.reduce(
      (max, item) => (Number.isInteger(item.order) && item.order > max ? item.order : max),
      0
    ) + 1;
  const normalizedTimeline = rawTimeline.map((item) => {
    let order = Number.isInteger(item.order) ? item.order : nextFallbackOrder++;
    if (seenOrders.has(order)) {
      order = nextFallbackOrder++;
    }
    seenOrders.add(order);
    return order === item.order ? item : { ...item, order };
  });

  const suite: StudySuite = {
    subject: record.suite.subject.trim(),
    timeline: normalizedTimeline,
    flashcards: record.suite.flashcards,
    quiz: record.suite.quiz,
    ...(modelUsed ? { modelUsed } : {}),
  };

  const now = new Date().toISOString();
  const createdAt =
    typeof record.createdAt === "string" && !Number.isNaN(Date.parse(record.createdAt))
      ? record.createdAt
      : now;
  const updatedAt =
    typeof record.updatedAt === "string" && !Number.isNaN(Date.parse(record.updatedAt))
      ? record.updatedAt
      : createdAt;

  return {
    id: record.id.trim(),
    createdAt,
    updatedAt,
    suite,
    progress: sanitizeProgress(record.progress, suite, record.id.trim(), createdAt),
  };
}

function sanitizePreferences(value: unknown): UserPreferences {
  if (!value || typeof value !== "object") {
    return { defaultTab: "timeline" };
  }
  const record = value as Record<string, unknown>;
  const tab = record.defaultTab;
  if (tab === "timeline" || tab === "flashcards" || tab === "quiz") {
    return { defaultTab: tab };
  }
  return { defaultTab: "timeline" };
}

function sanitizeActivityLog(
  value: unknown,
  validPlanIds: ReadonlySet<string>
): StudyActivityEvent[] {
  if (!Array.isArray(value)) return [];
  const clean: StudyActivityEvent[] = [];
  const seenIds = new Set<string>();

  for (const raw of value) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const r = raw as Record<string, unknown>;
    if (typeof r.id !== "string" || !r.id.trim() || seenIds.has(r.id)) continue;
    if (typeof r.planId !== "string" || !validPlanIds.has(r.planId)) continue;
    if (
      r.type !== "topic_completed" &&
      r.type !== "flashcard_reviewed" &&
      r.type !== "quiz_completed"
    ) {
      continue;
    }
    if (typeof r.timestamp !== "string" || Number.isNaN(Date.parse(r.timestamp))) continue;
    if (typeof r.refKey !== "string" || !r.refKey.trim()) continue;

    seenIds.add(r.id);
    clean.push({
      id: r.id,
      planId: r.planId,
      type: r.type,
      timestamp: r.timestamp,
      refKey: r.refKey,
    });
    if (clean.length >= MAX_ACTIVITY_EVENTS) break;
  }

  return clean;
}

export function parseStoreJson(raw: string | null): StorageLoadResult {
  if (!raw || !raw.trim()) {
    return {
      state: createDefaultStoreState(),
      recoveredFromError: false,
      errorMessage: null,
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return {
      state: createDefaultStoreState(),
      recoveredFromError: true,
      errorMessage: "Saved study data was corrupted and has been reset.",
    };
  }

  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      state: createDefaultStoreState(),
      recoveredFromError: true,
      errorMessage: "Saved study data had an invalid format and was reset.",
    };
  }

  const record = parsed as Record<string, unknown>;
  const isLegacyRecoverableVersion =
    (record.version === undefined ||
      (typeof record.version === "number" &&
        Number.isInteger(record.version) &&
        record.version >= 0 &&
        record.version < STORAGE_VERSION)) &&
    Array.isArray(record.plans);

  if (record.version !== STORAGE_VERSION && !isLegacyRecoverableVersion) {
    return {
      state: createDefaultStoreState(),
      recoveredFromError: true,
      errorMessage: "Saved study data used an unsupported or outdated format and could not be migrated.",
    };
  }

  const rawPlans = Array.isArray(record.plans) ? record.plans : [];
  const plans: StoredStudyPlan[] = [];
  const seenIds = new Set<string>();
  let droppedInvalidPlan = !Array.isArray(record.plans);

  for (const entry of rawPlans) {
    const clean = sanitizePlan(entry);
    if (clean && !seenIds.has(clean.id)) {
      seenIds.add(clean.id);
      plans.push(clean);
    } else {
      droppedInvalidPlan = true;
    }
  }

  const requestedActive =
    typeof record.activePlanId === "string" ? record.activePlanId : null;
  const activePlanId =
    requestedActive && plans.some((p) => p.id === requestedActive)
      ? requestedActive
      : plans[0]?.id ?? null;

  const validPlanIds = new Set(plans.map((p) => p.id));
  const recovered = droppedInvalidPlan || isLegacyRecoverableVersion;
  let errorMessage: string | null = null;
  if (isLegacyRecoverableVersion) {
    errorMessage = droppedInvalidPlan
      ? "Recovered valid plans from an older storage format; some invalid entries were skipped."
      : "Migrated saved study plans from an older storage format.";
  } else if (droppedInvalidPlan) {
    errorMessage = "Some invalid entries in saved study data were skipped.";
  }

  return {
    state: {
      version: STORAGE_VERSION,
      activePlanId,
      plans,
      preferences: sanitizePreferences(record.preferences),
      activityLog: sanitizeActivityLog(record.activityLog, validPlanIds),
    },
    recoveredFromError: recovered,
    errorMessage,
  };
}

export function loadStoreState(
  adapter: StorageAdapter | null = getDefaultStorageAdapter()
): StorageLoadResult {
  if (!adapter) {
    return {
      state: createDefaultStoreState(),
      recoveredFromError: false,
      errorMessage: null,
    };
  }

  try {
    const raw = adapter.getItem(STORAGE_KEY);
    const result = parseStoreJson(raw);
    if (result.recoveredFromError && raw && raw.trim() && result.state.plans.length === 0) {
      try {
        adapter.setItem(STORAGE_BACKUP_KEY, raw);
      } catch {
        // Ignore quota or storage restriction when backing up unparseable raw payload
      }
    }
    return result;
  } catch {
    return {
      state: createDefaultStoreState(),
      recoveredFromError: true,
      errorMessage: "Local storage is unavailable. Changes will only last for this session.",
    };
  }
}

export function saveStoreState(
  state: SyllabusStoreState,
  adapter: StorageAdapter | null = getDefaultStorageAdapter(),
  previousSerialized?: string | null
): { ok: boolean; serialized: string; error?: string } {
  const validPlanIds = new Set(state.plans.map((p) => p.id));
  const normalized: SyllabusStoreState = {
    version: STORAGE_VERSION,
    activePlanId:
      state.activePlanId && state.plans.some((p) => p.id === state.activePlanId)
        ? state.activePlanId
        : state.plans[0]?.id ?? null,
    plans: state.plans,
    preferences: sanitizePreferences(state.preferences),
    activityLog: sanitizeActivityLog(state.activityLog, validPlanIds),
  };

  const serialized = JSON.stringify(normalized);
  if (previousSerialized !== undefined && previousSerialized === serialized) {
    return { ok: true, serialized };
  }

  if (!adapter) {
    return { ok: false, serialized, error: "Local storage is unavailable." };
  }

  try {
    if (previousSerialized === undefined && adapter.getItem(STORAGE_KEY) === serialized) {
      return { ok: true, serialized };
    }
    adapter.setItem(STORAGE_KEY, serialized);
    return { ok: true, serialized };
  } catch {
    return {
      ok: false,
      serialized,
      error: "Could not save study data to local storage (storage may be full or restricted).",
    };
  }
}

export function addPlanToState(
  state: SyllabusStoreState,
  suite: StudySuite,
  nowIso: string = new Date().toISOString()
): { nextState: SyllabusStoreState; createdPlan: StoredStudyPlan } {
  const createdPlan: StoredStudyPlan = {
    id: createPlanId(),
    createdAt: nowIso,
    updatedAt: nowIso,
    suite,
    progress: createDefaultProgress(),
  };

  return {
    createdPlan,
    nextState: {
      ...state,
      activePlanId: createdPlan.id,
      plans: [createdPlan, ...state.plans],
    },
  };
}

export function setActivePlanInState(
  state: SyllabusStoreState,
  planId: string
): SyllabusStoreState {
  if (state.activePlanId === planId) return state;
  if (!state.plans.some((plan) => plan.id === planId)) return state;
  return {
    ...state,
    activePlanId: planId,
  };
}

export function removePlanFromState(
  state: SyllabusStoreState,
  planId: string
): SyllabusStoreState {
  const remaining = state.plans.filter((plan) => plan.id !== planId);
  if (remaining.length === state.plans.length) return state;
  const activePlanId =
    state.activePlanId === planId ? remaining[0]?.id ?? null : state.activePlanId;
  return {
    ...state,
    activePlanId,
    plans: remaining,
    activityLog: state.activityLog.filter((event) => event.planId !== planId),
  };
}

export function appendActivityEventInState(
  state: SyllabusStoreState,
  input: {
    planId: string;
    type: StudyActivityType;
    refKey: string;
    timestamp?: string;
    id?: string;
  }
): SyllabusStoreState {
  if (!state.plans.some((p) => p.id === input.planId)) return state;
  const timestamp = input.timestamp ?? new Date().toISOString();
  const parsedMs = Date.parse(timestamp);
  if (Number.isNaN(parsedMs)) return state;

  // Prevent duplicate quiz attempt logs and rapid duplicate events for the same target
  const isDuplicate = state.activityLog.some((existing) => {
    if (existing.planId !== input.planId || existing.type !== input.type || existing.refKey !== input.refKey) {
      return false;
    }
    if (input.type === "quiz_completed") return true;
    const existingMs = Date.parse(existing.timestamp);
    return !Number.isNaN(existingMs) && Math.abs(parsedMs - existingMs) < 1000;
  });

  if (isDuplicate) return state;

  const event: StudyActivityEvent = {
    id: input.id ?? `act-${parsedMs}-${Math.random().toString(36).slice(2, 8)}`,
    planId: input.planId,
    type: input.type,
    timestamp,
    refKey: input.refKey,
  };

  return {
    ...state,
    activityLog: [event, ...state.activityLog].slice(0, MAX_ACTIVITY_EVENTS),
  };
}

export function updatePlanProgressInState(
  state: SyllabusStoreState,
  planId: string,
  updater: (progress: StudyPlanProgress) => StudyPlanProgress,
  nowIso: string = new Date().toISOString()
): SyllabusStoreState {
  let changed = false;
  const plans = state.plans.map((plan) => {
    if (plan.id !== planId) return plan;
    const nextProgress = sanitizeProgress(updater(plan.progress), plan.suite, plan.id, plan.createdAt);
    if (JSON.stringify(nextProgress) === JSON.stringify(plan.progress)) return plan;
    changed = true;
    return {
      ...plan,
      updatedAt: nowIso,
      progress: nextProgress,
    };
  });

  if (!changed) return state;
  return {
    ...state,
    plans,
  };
}

export function setTopicStatusInProgress(
  progress: StudyPlanProgress,
  order: number,
  status: TopicStatus
): StudyPlanProgress {
  const completed = progress.completedTopicOrders.filter((n) => n !== order);
  const inProgress = progress.inProgressTopicOrders.filter((n) => n !== order);

  if (status === "completed") {
    completed.push(order);
  } else if (status === "in_progress") {
    inProgress.push(order);
  }

  return {
    ...progress,
    completedTopicOrders: completed,
    inProgressTopicOrders: inProgress,
  };
}

export function toggleTopicFlagInProgress(
  progress: StudyPlanProgress,
  order: number,
  flag: TopicFlag
): StudyPlanProgress {
  const field = flag === "difficult" ? "difficultTopicOrders" : "revisionTopicOrders";
  const current = progress[field];
  const exists = current.includes(order);
  const next = exists ? current.filter((n) => n !== order) : [...current, order];

  return {
    ...progress,
    [field]: next,
  };
}

export function setTopicNoteInProgress(
  progress: StudyPlanProgress,
  order: number,
  note: string,
  planId: string = "",
  topicTitle: string = "",
  nowIso: string = new Date().toISOString()
): StudyPlanProgress {
  const key = getTopicNoteKey(order);
  const nextNotes = { ...progress.notes };
  if (note.trim() === "" && note === "") {
    delete nextNotes[key];
  } else {
    nextNotes[key] = note;
  }

  const existingIndex = progress.topicNotes.findIndex((n) => n.topicOrder === order);
  let nextTopicNotes = progress.topicNotes.slice();

  if (!note.trim()) {
    if (existingIndex !== -1 && nextTopicNotes[existingIndex].id.startsWith("legacy-topic-")) {
      nextTopicNotes.splice(existingIndex, 1);
    } else if (existingIndex !== -1 && !nextTopicNotes[existingIndex].title.trim()) {
      nextTopicNotes.splice(existingIndex, 1);
    } else if (existingIndex !== -1) {
      nextTopicNotes[existingIndex] = {
        ...nextTopicNotes[existingIndex],
        content: note,
        updatedAt: nowIso,
      };
    }
  } else if (existingIndex !== -1) {
    nextTopicNotes[existingIndex] = {
      ...nextTopicNotes[existingIndex],
      content: note,
      updatedAt: nowIso,
    };
  } else {
    nextTopicNotes = [
      {
        id: `legacy-topic-${order}`,
        planId,
        topicOrder: order,
        title: topicTitle || `Topic ${order}`,
        content: note,
        createdAt: nowIso,
        updatedAt: nowIso,
      },
      ...nextTopicNotes,
    ];
  }

  return {
    ...progress,
    notes: nextNotes,
    topicNotes: nextTopicNotes,
  };
}

export function upsertTopicNoteInProgress(
  progress: StudyPlanProgress,
  planId: string,
  input: {
    id?: string;
    topicOrder: number;
    title: string;
    content: string;
  },
  nowIso: string = new Date().toISOString()
): StudyPlanProgress {
  if (!input.title.trim() && !input.content.trim()) {
    return input.id ? deleteTopicNoteInProgress(progress, input.id) : progress;
  }

  const existingIndex = input.id
    ? progress.topicNotes.findIndex((n) => n.id === input.id)
    : -1;

  let nextTopicNotes: TopicNoteRecord[];
  if (existingIndex !== -1) {
    const prev = progress.topicNotes[existingIndex];
    const updated: TopicNoteRecord = {
      ...prev,
      topicOrder: input.topicOrder,
      title: input.title,
      content: input.content,
      updatedAt: nowIso,
    };
    nextTopicNotes = progress.topicNotes.slice();
    nextTopicNotes[existingIndex] = updated;
  } else {
    const created: TopicNoteRecord = {
      id: input.id ?? createRecordId("note"),
      planId,
      topicOrder: input.topicOrder,
      title: input.title,
      content: input.content,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    nextTopicNotes = [created, ...progress.topicNotes];
  }

  const primaryForTopic = nextTopicNotes.find((n) => n.topicOrder === input.topicOrder);
  const nextNotes = { ...progress.notes };
  const key = getTopicNoteKey(input.topicOrder);
  if (primaryForTopic && primaryForTopic.content.trim()) {
    nextNotes[key] = primaryForTopic.content;
  } else {
    delete nextNotes[key];
  }

  return {
    ...progress,
    notes: nextNotes,
    topicNotes: nextTopicNotes,
  };
}

export function deleteTopicNoteInProgress(
  progress: StudyPlanProgress,
  noteId: string
): StudyPlanProgress {
  const target = progress.topicNotes.find((n) => n.id === noteId);
  if (!target) return progress;

  const nextTopicNotes = progress.topicNotes.filter((n) => n.id !== noteId);
  const nextNotes = { ...progress.notes };
  const remainingForTopic = nextTopicNotes.find((n) => n.topicOrder === target.topicOrder);
  const key = getTopicNoteKey(target.topicOrder);
  if (remainingForTopic && remainingForTopic.content.trim()) {
    nextNotes[key] = remainingForTopic.content;
  } else {
    delete nextNotes[key];
  }

  return {
    ...progress,
    notes: nextNotes,
    topicNotes: nextTopicNotes,
  };
}

export function toggleBookmarkInProgress(
  progress: StudyPlanProgress,
  planId: string,
  input: {
    targetType: BookmarkTargetType;
    targetRef: string;
    title: string;
    subtitle?: string;
    topicOrder?: number;
    fallbackIndex?: number;
  },
  nowIso: string = new Date().toISOString()
): { nextProgress: StudyPlanProgress; added: boolean } {
  const existing = progress.bookmarkItems.find(
    (b) => b.targetType === input.targetType && b.targetRef === input.targetRef
  );

  let nextItems: BookmarkRecord[];
  let added: boolean;

  if (existing) {
    nextItems = progress.bookmarkItems.filter((b) => b.id !== existing.id);
    added = false;
  } else {
    const created: BookmarkRecord = {
      id: createRecordId("bm"),
      planId,
      targetType: input.targetType,
      targetRef: input.targetRef,
      title: input.title,
      ...(input.subtitle ? { subtitle: input.subtitle } : {}),
      ...(input.topicOrder !== undefined ? { topicOrder: input.topicOrder } : {}),
      ...(input.fallbackIndex !== undefined ? { fallbackIndex: input.fallbackIndex } : {}),
      createdAt: nowIso,
    };
    nextItems = [created, ...progress.bookmarkItems];
    added = true;
  }

  return {
    added,
    nextProgress: {
      ...progress,
      bookmarkItems: nextItems,
      bookmarks: nextItems.map((b) => b.targetRef),
    },
  };
}

export function removeBookmarkByIdInProgress(
  progress: StudyPlanProgress,
  bookmarkId: string
): StudyPlanProgress {
  const nextItems = progress.bookmarkItems.filter((b) => b.id !== bookmarkId);
  if (nextItems.length === progress.bookmarkItems.length) return progress;
  return {
    ...progress,
    bookmarkItems: nextItems,
    bookmarks: nextItems.map((b) => b.targetRef),
  };
}

export function upsertStudyMaterialInProgress(
  progress: StudyPlanProgress,
  planId: string,
  input: {
    id?: string;
    topicOrder: number | null;
    title: string;
    url: string;
    description: string;
    category: MaterialCategory;
  },
  nowIso: string = new Date().toISOString()
): StudyPlanProgress {
  const urlCheck = validateResourceUrl(input.url);
  if (!urlCheck.ok || !input.title.trim()) return progress;

  const existingIndex = input.id
    ? progress.materials.findIndex((m) => m.id === input.id)
    : -1;

  let nextMaterials: StudyMaterialRecord[];
  if (existingIndex !== -1) {
    const prev = progress.materials[existingIndex];
    nextMaterials = progress.materials.slice();
    nextMaterials[existingIndex] = {
      ...prev,
      topicOrder: input.topicOrder,
      title: input.title.trim(),
      url: urlCheck.normalizedUrl,
      description: input.description,
      category: input.category,
      updatedAt: nowIso,
    };
  } else {
    const dupIndex = progress.materials.findIndex(
      (m) => m.url === urlCheck.normalizedUrl && m.topicOrder === input.topicOrder
    );
    if (dupIndex !== -1) {
      const prev = progress.materials[dupIndex];
      nextMaterials = progress.materials.slice();
      nextMaterials[dupIndex] = {
        ...prev,
        title: input.title.trim(),
        description: input.description,
        category: input.category,
        updatedAt: nowIso,
      };
      return {
        ...progress,
        materials: nextMaterials,
      };
    }

    const created: StudyMaterialRecord = {
      id: input.id ?? createRecordId("mat"),
      planId,
      topicOrder: input.topicOrder,
      title: input.title.trim(),
      url: urlCheck.normalizedUrl,
      description: input.description,
      category: input.category,
      createdAt: nowIso,
      updatedAt: nowIso,
    };
    nextMaterials = [created, ...progress.materials];
  }

  return {
    ...progress,
    materials: nextMaterials,
  };
}

export function deleteStudyMaterialInProgress(
  progress: StudyPlanProgress,
  materialId: string
): StudyPlanProgress {
  const nextMaterials = progress.materials.filter((m) => m.id !== materialId);
  if (nextMaterials.length === progress.materials.length) return progress;
  return {
    ...progress,
    materials: nextMaterials,
  };
}

export function recordFlashcardReviewInProgress(
  progress: StudyPlanProgress,
  cardIndex: number,
  response: FlashcardResponse,
  now: Date = new Date()
): StudyPlanProgress {
  if (!Number.isInteger(cardIndex) || cardIndex < 0) return progress;
  const key = String(cardIndex);
  const nextReview = calculateNextReview(progress.flashcardReviews[key], response, now);
  const nextReviews = {
    ...progress.flashcardReviews,
    [key]: nextReview,
  };
  const masteredCardIndices = Object.entries(nextReviews)
    .filter(([, rev]) => rev.masteryStatus === "mastered")
    .map(([idx]) => Number(idx))
    .sort((a, b) => a - b);

  return {
    ...progress,
    flashcardReviews: nextReviews,
    masteredCardIndices,
  };
}

export function recordQuizAttemptInProgress(
  progress: StudyPlanProgress,
  attempt: QuizAttemptRecord
): StudyPlanProgress {
  const nextHistory = [attempt, ...progress.quizHistory].slice(0, MAX_QUIZ_HISTORY_PER_PLAN);
  return {
    ...progress,
    quizResult: {
      score: attempt.score,
      total: attempt.total,
      completedAt: attempt.completedAt,
    },
    quizHistory: nextHistory,
  };
}

export function updatePreferencesInState(
  state: SyllabusStoreState,
  partial: Partial<UserPreferences>
): SyllabusStoreState {
  const nextPrefs = sanitizePreferences({ ...state.preferences, ...partial });
  if (nextPrefs.defaultTab === state.preferences.defaultTab) {
    return state;
  }
  return {
    ...state,
    preferences: nextPrefs,
  };
}
