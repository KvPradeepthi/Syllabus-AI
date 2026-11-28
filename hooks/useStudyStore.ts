"use client";

import { useCallback, useMemo, useSyncExternalStore } from "react";
import {
  createBackupEnvelope,
  type SyllabusBackupEnvelope,
} from "@/lib/backup";
import {
  STORAGE_KEY,
  addPlanToState,
  appendActivityEventInState,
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
  updatePlanProgressInState,
  updatePreferencesInState,
  upsertStudyMaterialInProgress,
  upsertTopicNoteInProgress,
  type StoredQuizResult,
  type StoredStudyPlan,
  type StudyPlanProgress,
  type SyllabusStoreState,
  type TopicFlag,
  type TopicStatus,
  type UserPreferences,
} from "@/lib/storage";
import type { QuizAttemptRecord } from "@/lib/quiz-engine";
import type { FlashcardResponse } from "@/lib/spaced-repetition";
import type { BookmarkTargetType, MaterialCategory } from "@/lib/workspace";
import type { StudySuite } from "@/lib/types";

type StoreSnapshot = {
  state: SyllabusStoreState;
  storageWarning: string | null;
  warningType: "load" | "write" | null;
};

const SERVER_SNAPSHOT: StoreSnapshot = {
  state: createDefaultStoreState(),
  storageWarning: null,
  warningType: null,
};

let clientSnapshot: StoreSnapshot | null = null;
let lastSerialized: string | null = null;
const listeners = new Set<() => void>();

function emitChange() {
  for (const listener of listeners) {
    listener();
  }
}

function handleWindowStorageEvent(event: StorageEvent) {
  if (event.key !== null && event.key !== STORAGE_KEY) return;
  const loaded = loadStoreState();
  clientSnapshot = {
    state: loaded.state,
    storageWarning: loaded.errorMessage,
    warningType: loaded.errorMessage ? "load" : null,
  };
  lastSerialized = loaded.recoveredFromError ? null : JSON.stringify(loaded.state);
  emitChange();
}

function getClientSnapshot(): StoreSnapshot {
  if (clientSnapshot === null) {
    const loaded = loadStoreState();
    clientSnapshot = {
      state: loaded.state,
      storageWarning: loaded.errorMessage,
      warningType: loaded.errorMessage ? "load" : null,
    };
    lastSerialized = loaded.recoveredFromError ? null : JSON.stringify(loaded.state);
  }
  return clientSnapshot;
}

function getServerSnapshot(): StoreSnapshot {
  return SERVER_SNAPSHOT;
}

function subscribe(listener: () => void): () => void {
  const hadListeners = listeners.size > 0;
  listeners.add(listener);

  if (!hadListeners && typeof window !== "undefined") {
    window.addEventListener("storage", handleWindowStorageEvent);
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && typeof window !== "undefined") {
      window.removeEventListener("storage", handleWindowStorageEvent);
    }
  };
}

function commitNextState(nextState: SyllabusStoreState) {
  const current = getClientSnapshot();
  if (nextState === current.state) return;

  const result = saveStoreState(nextState, undefined, lastSerialized);
  lastSerialized = result.serialized;

  let nextWarning = current.storageWarning;
  let nextWarningType = current.warningType;

  if (!result.ok) {
    nextWarning = result.error ?? "Could not persist changes locally.";
    nextWarningType = "write";
  } else if (current.warningType === "write") {
    nextWarning = null;
    nextWarningType = null;
  }

  clientSnapshot = {
    state: nextState,
    storageWarning: nextWarning,
    warningType: nextWarningType,
  };
  emitChange();
}

const noopSubscribe = () => () => {};

/**
 * Resets the module-level snapshot cache. Intended only for unit/integration tests
 * that swap localStorage contents between test cases.
 */
export function resetStudyStoreCacheForTests() {
  clientSnapshot = null;
  lastSerialized = null;
}

export function useStudyStore() {
  const hydrated = useSyncExternalStore(
    noopSubscribe,
    () => true,
    () => false
  );

  const snapshot = useSyncExternalStore(subscribe, getClientSnapshot, getServerSnapshot);

  const activePlan: StoredStudyPlan | null = useMemo(() => {
    if (!snapshot.state.activePlanId) return null;
    return snapshot.state.plans.find((p) => p.id === snapshot.state.activePlanId) ?? null;
  }, [snapshot.state.activePlanId, snapshot.state.plans]);

  const addPlan = useCallback((suite: StudySuite) => {
    const current = getClientSnapshot().state;
    const { nextState, createdPlan } = addPlanToState(current, suite);
    commitNextState(nextState);
    return createdPlan;
  }, []);

  const selectPlan = useCallback((planId: string) => {
    const current = getClientSnapshot().state;
    const nextState = setActivePlanInState(current, planId);
    commitNextState(nextState);
  }, []);

  const deletePlan = useCallback((planId: string) => {
    const current = getClientSnapshot().state;
    const nextState = removePlanFromState(current, planId);
    commitNextState(nextState);
  }, []);

  const updateProgress = useCallback(
    (planId: string, updater: (progress: StudyPlanProgress) => StudyPlanProgress) => {
      const current = getClientSnapshot().state;
      const nextState = updatePlanProgressInState(current, planId, updater);
      commitNextState(nextState);
    },
    []
  );

  const recordQuizResult = useCallback(
    (planId: string, score: number, total: number) => {
      const quizResult: StoredQuizResult = {
        score,
        total,
        completedAt: new Date().toISOString(),
      };
      updateProgress(planId, (prev) => ({
        ...prev,
        quizResult,
      }));
    },
    [updateProgress]
  );

  const recordQuizAttempt = useCallback((planId: string, attempt: QuizAttemptRecord) => {
    const current = getClientSnapshot().state;
    const withAttempt = updatePlanProgressInState(current, planId, (prev) =>
      recordQuizAttemptInProgress(prev, attempt)
    );
    const withActivity = appendActivityEventInState(withAttempt, {
      planId,
      type: "quiz_completed",
      refKey: `quiz:${attempt.id}`,
      timestamp: attempt.completedAt,
    });
    commitNextState(withActivity);
  }, []);

  const setTopicStatus = useCallback((planId: string, order: number, status: TopicStatus) => {
    const current = getClientSnapshot().state;
    const plan = current.plans.find((p) => p.id === planId);
    const wasCompleted = plan?.progress.completedTopicOrders.includes(order) ?? false;

    let nextState = updatePlanProgressInState(current, planId, (prev) =>
      setTopicStatusInProgress(prev, order, status)
    );
    if (status === "completed" && !wasCompleted && nextState !== current) {
      nextState = appendActivityEventInState(nextState, {
        planId,
        type: "topic_completed",
        refKey: getTopicNoteKey(order),
      });
    }
    commitNextState(nextState);
  }, []);

  const toggleTopicFlag = useCallback(
    (planId: string, order: number, flag: TopicFlag) => {
      updateProgress(planId, (prev) => toggleTopicFlagInProgress(prev, order, flag));
    },
    [updateProgress]
  );

  const setTopicNote = useCallback((planId: string, order: number, note: string) => {
    const current = getClientSnapshot().state;
    const plan = current.plans.find((p) => p.id === planId);
    const topicTitle = plan?.suite.timeline.find((t) => t.order === order)?.topic ?? "";
    const nextState = updatePlanProgressInState(current, planId, (prev) =>
      setTopicNoteInProgress(prev, order, note, planId, topicTitle)
    );
    commitNextState(nextState);
  }, []);

  const saveTopicNote = useCallback(
    (
      planId: string,
      input: { id?: string; topicOrder: number; title: string; content: string }
    ) => {
      updateProgress(planId, (prev) => upsertTopicNoteInProgress(prev, planId, input));
    },
    [updateProgress]
  );

  const deleteTopicNote = useCallback(
    (planId: string, noteId: string) => {
      updateProgress(planId, (prev) => deleteTopicNoteInProgress(prev, noteId));
    },
    [updateProgress]
  );

  const toggleBookmark = useCallback(
    (
      planId: string,
      input: {
        targetType: BookmarkTargetType;
        targetRef: string;
        title: string;
        subtitle?: string;
        topicOrder?: number;
        fallbackIndex?: number;
      }
    ): boolean => {
      const current = getClientSnapshot().state;
      let added = false;
      const nextState = updatePlanProgressInState(current, planId, (prev) => {
        const res = toggleBookmarkInProgress(prev, planId, input);
        added = res.added;
        return res.nextProgress;
      });
      commitNextState(nextState);
      return added;
    },
    []
  );

  const removeBookmark = useCallback(
    (planId: string, bookmarkId: string) => {
      updateProgress(planId, (prev) => removeBookmarkByIdInProgress(prev, bookmarkId));
    },
    [updateProgress]
  );

  const saveStudyMaterial = useCallback(
    (
      planId: string,
      input: {
        id?: string;
        topicOrder: number | null;
        title: string;
        url: string;
        description: string;
        category: MaterialCategory;
      }
    ) => {
      updateProgress(planId, (prev) => upsertStudyMaterialInProgress(prev, planId, input));
    },
    [updateProgress]
  );

  const deleteStudyMaterial = useCallback(
    (planId: string, materialId: string) => {
      updateProgress(planId, (prev) => deleteStudyMaterialInProgress(prev, materialId));
    },
    [updateProgress]
  );

  const recordFlashcardReview = useCallback(
    (planId: string, cardIndex: number, response: FlashcardResponse, now?: Date) => {
      const current = getClientSnapshot().state;
      const reviewDate = now ?? new Date();
      const withReview = updatePlanProgressInState(current, planId, (prev) =>
        recordFlashcardReviewInProgress(prev, cardIndex, response, reviewDate)
      );
      const withActivity =
        withReview !== current
          ? appendActivityEventInState(withReview, {
              planId,
              type: "flashcard_reviewed",
              refKey: `card:${cardIndex}`,
              timestamp: reviewDate.toISOString(),
            })
          : withReview;
      commitNextState(withActivity);
    },
    []
  );

  const setPreferences = useCallback((partial: Partial<UserPreferences>) => {
    const current = getClientSnapshot().state;
    const nextState = updatePreferencesInState(current, partial);
    commitNextState(nextState);
  }, []);

  const dismissStorageWarning = useCallback(() => {
    if (!clientSnapshot || !clientSnapshot.storageWarning) return;
    clientSnapshot = {
      ...clientSnapshot,
      storageWarning: null,
      warningType: null,
    };
    emitChange();
  }, []);

  const exportBackup = useCallback((): SyllabusBackupEnvelope => {
    const current = getClientSnapshot().state;
    return createBackupEnvelope(current);
  }, []);

  const restoreBackupState = useCallback(
    (incomingState: SyllabusStoreState): { ok: boolean; error?: string } => {
      const sanitized = parseStoreJson(JSON.stringify(incomingState)).state;
      const result = saveStoreState(sanitized);
      if (!result.ok) {
        return {
          ok: false,
          error:
            result.error ??
            "Could not restore backup to local storage (storage may be full or restricted). Existing data was preserved.",
        };
      }
      lastSerialized = result.serialized;
      clientSnapshot = {
        state: sanitized,
        storageWarning: null,
        warningType: null,
      };
      emitChange();
      return { ok: true };
    },
    []
  );

  return {
    hydrated,
    plans: snapshot.state.plans,
    activePlan,
    activityLog: snapshot.state.activityLog,
    preferences: snapshot.state.preferences,
    storageWarning: snapshot.storageWarning,
    addPlan,
    selectPlan,
    deletePlan,
    updateProgress,
    recordQuizResult,
    recordQuizAttempt,
    setTopicStatus,
    toggleTopicFlag,
    setTopicNote,
    saveTopicNote,
    deleteTopicNote,
    toggleBookmark,
    removeBookmark,
    saveStudyMaterial,
    deleteStudyMaterial,
    recordFlashcardReview,
    setPreferences,
    dismissStorageWarning,
    exportBackup,
    restoreBackupState,
  };
}
