import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Home from "@/app/page";
import { PwaStatusBar } from "@/components/PwaStatusBar";
import UploadZone from "@/components/UploadZone";
import { resetStudyStoreCacheForTests } from "@/hooks/useStudyStore";
import { STORAGE_KEY, STORAGE_VERSION, createDefaultProgress } from "@/lib/storage";

describe("PWA offline experience, install prompt, and update handling", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetStudyStoreCacheForTests();
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: true,
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: true,
    });
  });

  it("disables AI generation while offline, preserves user notes, and re-enables online", async () => {
    const user = userEvent.setup();
    const onSubmitText = vi.fn();

    const { rerender } = render(
      <UploadZone
        onSubmitFile={() => {}}
        onSubmitText={onSubmitText}
        loading={false}
        error={null}
        isOnline
      />
    );

    await user.click(screen.getByRole("button", { name: "Paste text" }));
    const textarea = screen.getByLabelText("Paste lecture notes or syllabus text");
    await user.type(textarea, "Week 1: Distributed Consensus and Raft");

    // Go offline
    rerender(
      <UploadZone
        onSubmitFile={() => {}}
        onSubmitText={onSubmitText}
        loading={false}
        error={null}
        isOnline={false}
      />
    );

    expect(screen.getByRole("status")).toHaveTextContent(
      /Internet connection is required to run AI syllabus generation/i
    );
    expect(textarea).toHaveValue("Week 1: Distributed Consensus and Raft");
    const submitOfflineBtn = screen.getByRole("button", { name: "Internet connection required" });
    expect(submitOfflineBtn).toBeDisabled();
    expect(onSubmitText).not.toHaveBeenCalled();

    // Come back online
    rerender(
      <UploadZone
        onSubmitFile={() => {}}
        onSubmitText={onSubmitText}
        loading={false}
        error={null}
        isOnline
      />
    );

    const submitOnlineBtn = screen.getByRole("button", { name: "Generate study suite" });
    expect(submitOnlineBtn).toBeEnabled();
    await user.click(submitOnlineBtn);
    expect(onSubmitText).toHaveBeenCalledWith("Week 1: Distributed Consensus and Raft");
  });

  it("renders PwaStatusBar banners cleanly and invokes install/update/dismiss handlers", async () => {
    const user = userEvent.setup();
    const onInstall = vi.fn();
    const onDismissInstall = vi.fn();
    const onApplyUpdate = vi.fn();
    const onDismissUpdate = vi.fn();

    render(
      <PwaStatusBar
        isOnline={false}
        canInstall
        updateAvailable
        onInstall={onInstall}
        onDismissInstall={onDismissInstall}
        onApplyUpdate={onApplyUpdate}
        onDismissUpdate={onDismissUpdate}
      />
    );

    expect(screen.getByText(/Offline mode/i)).toBeInTheDocument();
    expect(screen.getByText(/A new version of/i)).toBeInTheDocument();
    expect(screen.getByRole("region", { name: "Install SyllabusAI app" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Update & reload" }));
    expect(onApplyUpdate).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Later" }));
    expect(onDismissUpdate).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Install app" }));
    expect(onInstall).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(onDismissInstall).toHaveBeenCalledTimes(1);
  });

  it("keeps saved study plans, flashcards, quizzes, notes, and backup accessible offline", async () => {
    const user = userEvent.setup();

    const progress = createDefaultProgress();
    progress.completedTopicOrders = [1];
    progress.topicNotes = [
      {
        id: "n-off",
        planId: "plan-off",
        topicOrder: 1,
        title: "Offline Study Note",
        content: "Stored locally cleanly.",
        createdAt: "2026-11-28T08:00:00.000Z",
        updatedAt: "2026-11-28T08:00:00.000Z",
      },
    ];

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "plan-off",
        preferences: { defaultTab: "timeline" },
        activityLog: [],
        plans: [
          {
            id: "plan-off",
            createdAt: "2026-11-28T08:00:00.000Z",
            updatedAt: "2026-11-28T08:00:00.000Z",
            suite: {
              subject: "Compilers",
              timeline: [
                { order: 1, topic: "Lexical Analysis", summary: "Tokens and DFAs.", estimatedMinutes: 30 },
              ],
              flashcards: [{ front: "Lexer", back: "Converts source characters into tokens" }],
              quiz: [
                {
                  question: "What does a lexer emit?",
                  options: ["Tokens", "Bytecode"],
                  correctIndex: 0,
                  explanation: "Lexical analysis produces tokens.",
                },
              ],
            },
            progress,
          },
        ],
      })
    );

    Object.defineProperty(window.navigator, "onLine", {
      configurable: true,
      value: false,
    });

    render(<Home />);

    // Offline indicator + existing persisted workspace remain accessible
    expect(screen.getByText(/Offline mode/i)).toBeInTheDocument();
    expect(screen.getAllByText("Compilers").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("button", { name: "Export backup" })).toBeEnabled();

    // Study workspace tabs (Timeline, Flashcards, Quiz) remain interactive offline
    await user.click(screen.getByRole("button", { name: "Continue learning" }));
    expect(screen.getAllByText("Lexical Analysis").length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("tab", { name: "Flashcards" }));
    expect(screen.getAllByText("Lexer").length).toBeGreaterThanOrEqual(1);

    await user.click(screen.getByRole("tab", { name: "Quiz" }));
    await user.click(screen.getByRole("radio", { name: "Tokens" }));
    expect(screen.getByText(/Lexical analysis produces tokens\./i)).toBeInTheDocument();

    // Navigating to AI generation offline explains internet requirement and restores when online returns
    await user.click(screen.getByRole("button", { name: "New upload" }));
    expect(screen.getByText(/Internet connection is required to run AI syllabus generation/i)).toBeInTheDocument();

    act(() => {
      Object.defineProperty(window.navigator, "onLine", {
        configurable: true,
        value: true,
      });
      window.dispatchEvent(new Event("online"));
    });

    expect(
      screen.queryByText(/Internet connection is required to run AI syllabus generation/i)
    ).not.toBeInTheDocument();
  });
});
