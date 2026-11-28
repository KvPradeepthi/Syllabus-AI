"use client";

import { useEffect, useRef, useState } from "react";
import AnalyticsView from "@/components/AnalyticsView";
import Dashboard from "@/components/Dashboard";
import { PwaStatusBar } from "@/components/PwaStatusBar";
import SavedWorkspace, { type WorkspaceNavigationTarget } from "@/components/SavedWorkspace";
import StudyWorkspace from "@/components/StudyWorkspace";
import UploadZone from "@/components/UploadZone";
import { ErrorState, ToastProvider, useToast } from "@/components/ui";
import { usePwaStatus } from "@/hooks/usePwaStatus";
import { useStudyStore } from "@/hooks/useStudyStore";
import { getGeminiModelLabel, validateStudySuite } from "@/lib/gemini-config";
import type { StudyTab, SyllabusStoreState } from "@/lib/storage";
import type { StudySuite } from "@/lib/types";

const CLIENT_GENERATE_TIMEOUT_MS = 65_000;

type AppView = "dashboard" | "upload" | "study" | "analytics" | "workspace";

type StudyFocusTarget = {
  topicOrder: number | null;
  cardIndex: number | null;
  questionIndex: number | null;
  nonce: number;
};

function HomeContent() {
  const {
    hydrated,
    plans,
    activePlan,
    activityLog,
    storageWarning,
    addPlan,
    selectPlan,
    deletePlan,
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
    exportBackup,
    restoreBackupState,
    dismissStorageWarning,
  } = useStudyStore();

  const { toast } = useToast();
  const pwa = usePwaStatus();

  const [view, setView] = useState<AppView>("dashboard");
  const [tab, setTab] = useState<StudyTab>("timeline");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const generatingRef = useRef(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  async function generate(formData: FormData) {
    if (generatingRef.current) return;
    if (!pwa.isOnline || (typeof navigator !== "undefined" && navigator.onLine === false)) {
      setError("You appear to be offline. Internet connectivity is required to generate a study plan.");
      return;
    }
    generatingRef.current = true;
    setLoading(true);
    setError(null);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    let timedOut = false;
    const timeoutId = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, CLIENT_GENERATE_TIMEOUT_MS);

    try {
      const res = await fetch("/api/generate", {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });
      let data: (StudySuite & { error?: string }) | null = null;
      try {
        data = (await res.json()) as StudySuite & { error?: string };
      } catch {
        // Handle non-JSON response from proxy or network
      }
      if (!res.ok) {
        throw new Error(data?.error || `Request failed (${res.status}). Please try again.`);
      }
      if (!data || !validateStudySuite(data)) {
        throw new Error("Received an incomplete or unexpected study plan response. Please try again.");
      }

      if (!mountedRef.current) return;
      const created = addPlan(data);
      setTab("timeline");
      setView("study");
      toast({
        title: "Study plan ready",
        description: `Saved "${created.suite.subject}" to your workspace.`,
        variant: "success",
      });
    } catch (e: unknown) {
      if (!mountedRef.current) return;
      const errName = e instanceof Error ? e.name : "";
      const errMessage = e instanceof Error ? e.message : "";
      let msg = errMessage || "Something went wrong. Please try again.";
      if (timedOut || errName === "AbortError") {
        msg = "Generation timed out. If you uploaded a large file, try a smaller document or paste text directly.";
      } else if (errMessage === "Failed to fetch") {
        msg = "Network error while contacting the server. Check your connection and try again.";
      }
      setError(msg);
    } finally {
      clearTimeout(timeoutId);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
      generatingRef.current = false;
      if (mountedRef.current) {
        setLoading(false);
      }
    }
  }

  function handleFile(file: File) {
    const fd = new FormData();
    fd.append("file", file);
    generate(fd);
  }

  function handleText(text: string) {
    const fd = new FormData();
    fd.append("text", text);
    generate(fd);
  }

  const [focusTarget, setFocusTarget] = useState<StudyFocusTarget>({
    topicOrder: null,
    cardIndex: null,
    questionIndex: null,
    nonce: 0,
  });

  function handleOpenPlan(planId: string, initialTab: StudyTab = "timeline") {
    selectPlan(planId);
    setTab(initialTab);
    setFocusTarget((prev) => ({
      topicOrder: null,
      cardIndex: null,
      questionIndex: null,
      nonce: prev.nonce,
    }));
    setView("study");
  }

  function handleNavigateFromWorkspace(target: WorkspaceNavigationTarget) {
    selectPlan(target.planId);
    setTab(target.tab);
    setFocusTarget((prev) => ({
      topicOrder: typeof target.topicOrder === "number" ? target.topicOrder : null,
      cardIndex: typeof target.cardIndex === "number" ? target.cardIndex : null,
      questionIndex: typeof target.questionIndex === "number" ? target.questionIndex : null,
      nonce: prev.nonce + 1,
    }));
    setView("study");
  }

  function handleDeletePlan(planId: string) {
    const target = plans.find((p) => p.id === planId);
    deletePlan(planId);
    if (target) {
      toast({
        title: "Study plan removed",
        description: `Deleted "${target.suite.subject}" from local storage.`,
        variant: "info",
      });
    }
  }

  function handleRestoreBackup(nextState: SyllabusStoreState) {
    const result = restoreBackupState(nextState);
    if (result.ok) {
      toast({
        title: "Backup restored",
        description: "Workspace data was restored from your backup file.",
        variant: "success",
      });
    }
    return result;
  }

  const effectiveView: AppView = view === "study" && !activePlan ? "dashboard" : view;
  const activeModelLabel =
    effectiveView === "study" ? getGeminiModelLabel(activePlan?.suite.modelUsed) : null;

  return (
    <>
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-[var(--radius-md)] focus:bg-highlighter focus:px-4 focus:py-2 focus:font-mono focus:text-xs focus:font-semibold focus:text-ink focus:shadow-[var(--shadow-md)] focus:outline-none focus:ring-2 focus:ring-ink"
      >
        Skip to main content
      </a>
      <main id="main-content" tabIndex={-1} className="flex-1 flex flex-col outline-none">
      <PwaStatusBar
        isOnline={pwa.isOnline}
        canInstall={pwa.canInstall}
        updateAvailable={pwa.updateAvailable}
        onInstall={pwa.promptInstall}
        onDismissInstall={pwa.dismissInstallPrompt}
        onApplyUpdate={pwa.applyUpdate}
        onDismissUpdate={pwa.dismissUpdate}
      />
      {storageWarning && effectiveView !== "dashboard" && (
        <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 pt-6">
          <ErrorState
            title="Storage notice"
            message={storageWarning}
            onRetry={dismissStorageWarning}
            retryLabel="Dismiss"
          />
        </div>
      )}

      {effectiveView === "dashboard" && (
        <div className="flex-1">
          <Dashboard
            hydrated={hydrated}
            plans={plans}
            activePlan={activePlan}
            storageWarning={storageWarning}
            onDismissStorageWarning={dismissStorageWarning}
            onGenerateNew={() => {
              setError(null);
              setView("upload");
            }}
            onOpenPlan={handleOpenPlan}
            onDeletePlan={handleDeletePlan}
            onOpenAnalytics={() => setView("analytics")}
            onOpenWorkspace={() => setView("workspace")}
            onExportBackup={exportBackup}
            onRestoreBackup={handleRestoreBackup}
          />
        </div>
      )}

      {effectiveView === "workspace" && (
        <SavedWorkspace
          hydrated={hydrated}
          plans={plans}
          activePlan={activePlan}
          onBackToDashboard={() => setView("dashboard")}
          onGenerateNew={() => {
            setError(null);
            setView("upload");
          }}
          onNavigateToTarget={handleNavigateFromWorkspace}
          onSaveTopicNote={(planId, input) => {
            saveTopicNote(planId, input);
            toast({ title: "Note saved", variant: "success" });
          }}
          onDeleteTopicNote={(planId, noteId) => {
            deleteTopicNote(planId, noteId);
            toast({ title: "Note deleted", variant: "info" });
          }}
          onRemoveBookmark={(planId, bookmarkId) => {
            removeBookmark(planId, bookmarkId);
            toast({ title: "Bookmark removed", variant: "info" });
          }}
          onSaveMaterial={(planId, input) => {
            saveStudyMaterial(planId, input);
            toast({ title: "Study material saved", variant: "success" });
          }}
          onDeleteMaterial={(planId, materialId) => {
            deleteStudyMaterial(planId, materialId);
            toast({ title: "Material deleted", variant: "info" });
          }}
        />
      )}

      {effectiveView === "analytics" && (
        <div className="flex-1">
          <AnalyticsView
            hydrated={hydrated}
            plans={plans}
            activePlan={activePlan}
            activityLog={activityLog}
            onBackToDashboard={() => setView("dashboard")}
            onGenerateNew={() => {
              setError(null);
              setView("upload");
            }}
            onOpenPlanSection={handleOpenPlan}
          />
        </div>
      )}

      {effectiveView === "upload" && (
        <div className="flex-1 flex items-center justify-center px-6 py-12 sm:py-16">
          <UploadZone
            onSubmitFile={handleFile}
            onSubmitText={handleText}
            loading={loading}
            error={error}
            isOnline={pwa.isOnline}
            onClearError={() => setError(null)}
            onBackToDashboard={() => {
              setError(null);
              setView("dashboard");
            }}
          />
        </div>
      )}

      {effectiveView === "study" && activePlan && (
        <StudyWorkspace
          plan={activePlan}
          activeTab={tab}
          onTabChange={setTab}
          onBackToDashboard={() => setView("dashboard")}
          onNewUpload={() => {
            setError(null);
            setView("upload");
          }}
          onOpenWorkspace={() => setView("workspace")}
          focusedTopicOrder={focusTarget.topicOrder}
          focusedCardIndex={focusTarget.cardIndex}
          focusedQuestionIndex={focusTarget.questionIndex}
          focusNonce={focusTarget.nonce}
          onQuizAttemptSubmit={(attempt) => {
            recordQuizAttempt(activePlan.id, attempt);
          }}
          onSetTopicStatus={(order, status) => {
            setTopicStatus(activePlan.id, order, status);
          }}
          onToggleTopicFlag={(order, flag) => {
            toggleTopicFlag(activePlan.id, order, flag);
          }}
          onSetTopicNote={(order, note) => {
            setTopicNote(activePlan.id, order, note);
          }}
          onSaveTopicNote={(input) => {
            saveTopicNote(activePlan.id, input);
          }}
          onDeleteTopicNote={(noteId) => {
            deleteTopicNote(activePlan.id, noteId);
          }}
          onToggleBookmark={(input) => {
            const added = toggleBookmark(activePlan.id, input);
            toast({
              title: added ? "Added to bookmarks" : "Bookmark removed",
              variant: added ? "success" : "info",
            });
          }}
          onReviewFlashcard={(cardIndex, response) => {
            recordFlashcardReview(activePlan.id, cardIndex, response);
          }}
        />
      )}

      <footer className="w-full text-center py-6 text-[11px] font-mono text-paper-dim border-t border-ink-line/40 mt-auto shrink-0">
        <p className="mb-1">
          Created by <span className="text-paper font-semibold">Veera Pradeepthi Kamichetty</span>
        </p>
        <p>
          {activeModelLabel ? (
            <>
              Generated with <span className="text-highlighter">{activeModelLabel}</span>
            </>
          ) : (
            <>
              Powered by <span className="text-highlighter">Google Gemini</span>
            </>
          )}
        </p>
      </footer>
    </main>
    </>
  );
}

export default function Home() {
  return (
    <ToastProvider>
      <HomeContent />
    </ToastProvider>
  );
}
