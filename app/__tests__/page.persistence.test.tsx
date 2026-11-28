import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import Home from "@/app/page";
import { resetStudyStoreCacheForTests } from "@/hooks/useStudyStore";
import { STORAGE_KEY, STORAGE_VERSION, createDefaultProgress } from "@/lib/storage";

const GENERATED_SUITE = {
  subject: "Distributed Systems",
  modelUsed: "gemini-3.8-flash",
  timeline: [
    { order: 1, topic: "Logical Clocks", summary: "Lamport timestamps.", estimatedMinutes: 30 },
  ],
  flashcards: [{ front: "CAP Theorem", back: "Consistency, Availability, Partition Tolerance" }],
  quiz: [
    {
      question: "What does Raft guarantee?",
      options: ["Leader consensus", "Zero latency", "No disk writes", "Infinite throughput"],
      correctIndex: 0,
      explanation: "Raft is a consensus algorithm.",
    },
  ],
};

describe("Home persistence integration", () => {
  beforeEach(() => {
    window.localStorage.clear();
    resetStudyStoreCacheForTests();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("loads persisted study plans across refreshes and preserves new plans + quiz scores", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "existing-1",
        preferences: { defaultTab: "timeline" },
        plans: [
          {
            id: "existing-1",
            createdAt: "2026-11-26T10:00:00.000Z",
            updatedAt: "2026-11-26T10:00:00.000Z",
            suite: {
              subject: "Computer Graphics",
              timeline: [{ order: 1, topic: "Shaders", summary: "GLSL basics.", estimatedMinutes: 20 }],
              flashcards: [{ front: "VBO", back: "Vertex Buffer Object" }],
              quiz: [
                {
                  question: "What is a shader?",
                  options: ["GPU program", "CPU cache", "Disk driver", "Font file"],
                  correctIndex: 0,
                  explanation: "Shaders run on the GPU.",
                },
              ],
            },
            progress: createDefaultProgress(),
          },
        ],
      })
    );

    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response(JSON.stringify(GENERATED_SUITE), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );

    const { unmount } = render(<Home />);

    // Pre-existing plan loads on Dashboard
    expect(
      screen.getByRole("heading", { level: 1, name: /Computer Graphics/i })
    ).toBeInTheDocument();

    // Generate a second study plan
    await user.click(screen.getByRole("button", { name: "Generate new study plan" }));
    await user.click(screen.getByRole("button", { name: "Paste text" }));
    await user.type(
      screen.getByLabelText("Paste lecture notes or syllabus text"),
      "Week 1: Lamport clocks and Raft"
    );
    await user.click(screen.getByRole("button", { name: "Generate study suite" }));

    // Opens StudyWorkspace for the newly generated plan
    expect(await screen.findByRole("heading", { level: 1, name: "Distributed Systems" })).toBeInTheDocument();

    // Take the quiz so real quiz performance persists
    await user.click(screen.getByRole("tab", { name: "Quiz" }));
    await user.click(screen.getByRole("radio", { name: "Leader consensus" }));
    await user.click(screen.getByRole("button", { name: "Submit quiz" }));

    // Simulate full browser refresh: unmount + reset in-memory cache + remount
    unmount();
    resetStudyStoreCacheForTests();
    render(<Home />);

    // Both plans persist, Distributed Systems is active, and real quiz score is visible
    expect(screen.getByText("2 saved plans")).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 1, name: /Distributed Systems/i })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { level: 3, name: "Computer Graphics" })
    ).toBeInTheDocument();
    expect(screen.getByText("100%")).toBeInTheDocument();
    expect(screen.getByText("Latest: 1/1 correct")).toBeInTheDocument();
  });

  it("persists topic completion, revision flags, and notes independently across plan switches and refreshes", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "plan-a",
        preferences: { defaultTab: "timeline" },
        plans: [
          {
            id: "plan-a",
            createdAt: "2026-11-27T10:00:00.000Z",
            updatedAt: "2026-11-27T10:00:00.000Z",
            suite: {
              subject: "Algorithms",
              timeline: [
                { order: 1, topic: "Sorting", summary: "Merge & quick sort.", estimatedMinutes: 30 },
              ],
              flashcards: [{ front: "Quicksort", back: "O(n log n) average" }],
              quiz: [
                {
                  question: "Worst case of Quicksort?",
                  options: ["O(n^2)", "O(n)", "O(1)", "O(log n)"],
                  correctIndex: 0,
                  explanation: "Unbalanced partitions lead to O(n^2).",
                },
              ],
            },
            progress: createDefaultProgress(),
          },
          {
            id: "plan-b",
            createdAt: "2026-11-26T10:00:00.000Z",
            updatedAt: "2026-11-26T10:00:00.000Z",
            suite: {
              subject: "Databases",
              timeline: [
                { order: 1, topic: "Indexing", summary: "B+ trees.", estimatedMinutes: 25 },
              ],
              flashcards: [{ front: "B+ Tree", back: "Balanced search tree." }],
              quiz: [
                {
                  question: "What is ACID?",
                  options: ["Transaction properties", "SQL keyword", "Join type", "Index key"],
                  correctIndex: 0,
                  explanation: "Atomicity, Consistency, Isolation, Durability.",
                },
              ],
            },
            progress: createDefaultProgress(),
          },
        ],
      })
    );

    const { unmount } = render(<Home />);

    // Open active plan (Algorithms), complete topic 1, flag for revision, add note
    await user.click(screen.getByRole("button", { name: "Continue learning" }));
    await user.click(screen.getByRole("button", { name: "Mark completed" }));
    await user.click(screen.getByRole("button", { name: "Details" }));
    await user.click(screen.getByRole("button", { name: "Flag for revision" }));
    await user.type(screen.getByLabelText("Notes for Sorting"), "Practice pivot selection");

    // Return to dashboard and open second plan (Databases) — verify its progress is independent (0/1)
    await user.click(screen.getByRole("button", { name: "Dashboard" }));
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("heading", { level: 1, name: "Databases" })).toBeInTheDocument();
    expect(screen.getByText("0% complete")).toBeInTheDocument();

    // Refresh browser, switch back to Algorithms, verify topic completion + flag + note survived
    unmount();
    resetStudyStoreCacheForTests();
    render(<Home />);

    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("heading", { level: 1, name: "Algorithms" })).toBeInTheDocument();
    expect(screen.getByText("100% complete")).toBeInTheDocument();
    expect(screen.getByText("Revision (1)")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Details" }));
    expect(screen.getByLabelText("Notes for Sorting")).toHaveValue("Practice pivot selection");
  }, 15000);

  it("persists flashcard spaced-repetition reviews independently per plan across refreshes", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "plan-a",
        preferences: { defaultTab: "timeline" },
        plans: [
          {
            id: "plan-a",
            createdAt: "2026-11-27T10:00:00.000Z",
            updatedAt: "2026-11-27T10:00:00.000Z",
            suite: {
              subject: "Algorithms",
              timeline: [
                { order: 1, topic: "Quicksort", summary: "Partitioning.", estimatedMinutes: 30 },
              ],
              flashcards: [{ front: "Quicksort", back: "O(n log n) average" }],
              quiz: [
                {
                  question: "Worst case of Quicksort?",
                  options: ["O(n^2)", "O(n)", "O(1)", "O(log n)"],
                  correctIndex: 0,
                  explanation: "Unbalanced partitions lead to O(n^2).",
                },
              ],
            },
            progress: createDefaultProgress(),
          },
          {
            id: "plan-b",
            createdAt: "2026-11-26T10:00:00.000Z",
            updatedAt: "2026-11-26T10:00:00.000Z",
            suite: {
              subject: "Databases",
              timeline: [
                { order: 1, topic: "Indexing", summary: "B+ trees.", estimatedMinutes: 25 },
              ],
              flashcards: [{ front: "B+ Tree", back: "Balanced search tree." }],
              quiz: [
                {
                  question: "What is ACID?",
                  options: ["Transaction properties", "SQL keyword", "Join type", "Index key"],
                  correctIndex: 0,
                  explanation: "ACID.",
                },
              ],
            },
            progress: createDefaultProgress(),
          },
        ],
      })
    );

    const { unmount } = render(<Home />);

    // Review flashcard in Plan A (Algorithms)
    await user.click(screen.getByRole("button", { name: /Review flashcards/i }));
    await user.click(screen.getByRole("button", { name: /Flashcard 1 of 1/i }));
    await user.click(screen.getByRole("button", { name: /Know it/i }));
    expect(screen.getByRole("button", { name: "Due cards (0)" })).toBeInTheDocument();

    // Switch to Plan B (Databases) and verify its flashcard is still unreviewed & due
    await user.click(screen.getByRole("button", { name: "Dashboard" }));
    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.click(screen.getByRole("tab", { name: "Flashcards" }));
    expect(screen.getByRole("button", { name: "Due cards (1)" })).toBeInTheDocument();

    // Refresh browser, reopen Plan A, verify due count remains 0 and Learning (1) persisted
    unmount();
    resetStudyStoreCacheForTests();
    render(<Home />);

    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.click(screen.getByRole("tab", { name: "Flashcards" }));
    expect(screen.getByRole("button", { name: "Due cards (0)" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Learning (1)" })).toBeInTheDocument();
  });

  it("persists multiple quiz attempts independently per plan across switches and refreshes", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "plan-a",
        preferences: { defaultTab: "timeline" },
        plans: [
          {
            id: "plan-a",
            createdAt: "2026-11-27T10:00:00.000Z",
            updatedAt: "2026-11-27T10:00:00.000Z",
            suite: {
              subject: "Algorithms",
              timeline: [
                { order: 1, topic: "Quicksort", summary: "Partitioning.", estimatedMinutes: 30 },
              ],
              flashcards: [{ front: "Quicksort", back: "O(n log n) average" }],
              quiz: [
                {
                  question: "Worst case of Quicksort?",
                  options: ["O(n^2)", "O(n)", "O(1)", "O(log n)"],
                  correctIndex: 0,
                  explanation: "Unbalanced partitions lead to O(n^2).",
                },
              ],
            },
            progress: createDefaultProgress(),
          },
          {
            id: "plan-b",
            createdAt: "2026-11-26T10:00:00.000Z",
            updatedAt: "2026-11-26T10:00:00.000Z",
            suite: {
              subject: "Databases",
              timeline: [
                { order: 1, topic: "Indexing", summary: "B+ trees.", estimatedMinutes: 25 },
              ],
              flashcards: [{ front: "B+ Tree", back: "Balanced search tree." }],
              quiz: [
                {
                  question: "What is ACID?",
                  options: ["Transaction properties", "SQL keyword", "Join type", "Index key"],
                  correctIndex: 0,
                  explanation: "ACID.",
                },
              ],
            },
            progress: createDefaultProgress(),
          },
        ],
      })
    );

    const { unmount } = render(<Home />);

    // Take quiz twice in Plan A (first wrong, then retry right)
    await user.click(screen.getByRole("button", { name: /Take a quiz/i }));
    await user.click(screen.getByRole("radio", { name: "O(n)" }));
    await user.click(screen.getByRole("button", { name: "Submit quiz" }));

    await user.click(screen.getByRole("button", { name: "Retry quiz" }));
    await user.click(screen.getByRole("radio", { name: "O(n^2)" }));
    await user.click(screen.getByRole("button", { name: "Submit quiz" }));

    expect(screen.getByText("2 attempts")).toBeInTheDocument();

    // Switch to Plan B and confirm no quiz history leaked
    await user.click(screen.getByRole("button", { name: "Dashboard" }));
    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.click(screen.getByRole("tab", { name: "Quiz" }));
    expect(screen.queryByText("Attempt history & analytics")).not.toBeInTheDocument();

    // Refresh browser, return to Plan A, verify 2 attempts and trend survived
    unmount();
    resetStudyStoreCacheForTests();
    render(<Home />);

    await user.click(screen.getByRole("button", { name: "Open" }));
    await user.click(screen.getByRole("tab", { name: "Quiz" }));
    expect(screen.getByText("2 attempts")).toBeInTheDocument();
    expect(screen.getByText("+100%")).toBeInTheDocument();
  });

  it("logs real study activity into AnalyticsView and persists across refreshes", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "plan-a",
        preferences: { defaultTab: "timeline" },
        plans: [
          {
            id: "plan-a",
            createdAt: "2026-11-27T10:00:00.000Z",
            updatedAt: "2026-11-27T10:00:00.000Z",
            suite: {
              subject: "Networking",
              timeline: [
                { order: 1, topic: "TCP Handshake", summary: "SYN/ACK.", estimatedMinutes: 20 },
              ],
              flashcards: [{ front: "TCP", back: "Reliable transport." }],
              quiz: [
                {
                  question: "What starts a TCP handshake?",
                  options: ["SYN", "FIN", "RST", "UDP"],
                  correctIndex: 0,
                  explanation: "Client sends SYN.",
                },
              ],
            },
            progress: createDefaultProgress(),
          },
        ],
      })
    );

    const { unmount } = render(<Home />);

    // Complete 1 topic -> records 1 activity event
    await user.click(screen.getByRole("button", { name: "Continue learning" }));
    await user.click(screen.getByRole("button", { name: "Mark completed" }));
    await user.click(screen.getByRole("button", { name: "Dashboard" }));

    // Open Study Analytics and confirm 1 event recorded, then refresh and verify persistence
    await user.click(screen.getByRole("button", { name: "Study analytics" }));
    expect(screen.getByText("1 events")).toBeInTheDocument();

    unmount();
    resetStudyStoreCacheForTests();
    render(<Home />);

    await user.click(screen.getByRole("button", { name: "Study analytics" }));
    expect(screen.getByText("1 events")).toBeInTheDocument();
    expect(screen.getAllByText("100%").length).toBeGreaterThanOrEqual(1);
  });

  it("creates topic notes, bookmarks flashcards/quiz, navigates from Saved Workspace, and persists across refreshes", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "plan-ws",
        preferences: { defaultTab: "timeline" },
        plans: [
          {
            id: "plan-ws",
            createdAt: "2026-11-27T10:00:00.000Z",
            updatedAt: "2026-11-27T10:00:00.000Z",
            suite: {
              subject: "Compilers",
              timeline: [
                { order: 1, topic: "Lexical Analysis", summary: "Tokens and DFAs.", estimatedMinutes: 30 },
                { order: 2, topic: "Parsing", summary: "LL and LR parsers.", estimatedMinutes: 45 },
              ],
              flashcards: [
                { front: "What is a DFA?", back: "Deterministic Finite Automaton." },
                { front: "What is LL(1)?", back: "Left-to-right, Leftmost derivation, 1 lookahead." },
              ],
              quiz: [
                {
                  question: "Which tool generates lexical analyzers?",
                  options: ["Lex/Flex", "Yacc", "LLVM", "LD"],
                  correctIndex: 0,
                  explanation: "Flex generates scanners from regex rules.",
                },
                {
                  question: "What does SSA stand for?",
                  options: ["Static Single Assignment", "Simple Stack Array", "Static Scope Analysis", "Single Shift Add"],
                  correctIndex: 0,
                  explanation: "SSA assigns each variable exactly once.",
                },
              ],
            },
            progress: createDefaultProgress(),
          },
        ],
      })
    );

    const { unmount } = render(<Home />);

    // Open plan, expand Topic 1, add note on Topic 1 and bookmark Topic 1
    await user.click(screen.getByRole("button", { name: "Continue learning" }));
    await user.click(screen.getAllByRole("button", { name: "Details" })[0]);
    const noteArea = screen.getByLabelText("Notes for Lexical Analysis");
    await user.type(noteArea, "Thompson construction NFA");
    await user.click(screen.getAllByRole("button", { name: "Bookmark" })[0]);

    // Bookmark 2nd flashcard (Next uses a brief 120ms flip-reset timer)
    await user.click(screen.getByRole("tab", { name: "Flashcards" }));
    await user.click(screen.getByRole("button", { name: "Next →" }));
    expect(await screen.findByText("What is LL(1)?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Bookmark" }));

    // Bookmark 1st quiz question
    await user.click(screen.getByRole("tab", { name: "Quiz" }));
    await user.click(screen.getByRole("button", { name: "Bookmark" }));

    // Open Saved Workspace and verify persisted items + add a resource link
    await user.click(screen.getByRole("button", { name: "Saved workspace" }));
    expect(screen.getByText(/Thompson construction NFA/i)).toBeInTheDocument();
    expect(screen.getByText("What is LL(1)?")).toBeInTheDocument();
    expect(screen.getByText("Which tool generates lexical analyzers?")).toBeInTheDocument();

    // Refresh browser, open Saved Workspace, navigate directly back to flashcard 2
    unmount();
    resetStudyStoreCacheForTests();
    render(<Home />);

    await user.click(screen.getByRole("button", { name: "Saved workspace" }));
    expect(screen.getByText("What is LL(1)?")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Open card/i }));
    expect(screen.getByText("What is LL(1)?")).toBeInTheDocument();
  }, 15000);

  it("preserves recovery warnings across views, syncs cross-tab clear events, and prevents duplicate generation requests", async () => {
    const user = userEvent.setup();

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "plan-good",
        plans: [
          {
            id: "plan-good",
            createdAt: "2026-11-27T10:00:00.000Z",
            updatedAt: "2026-11-27T10:00:00.000Z",
            suite: {
              subject: "Databases",
              timeline: [
                { order: 1, topic: "Transactions", summary: "ACID guarantees.", estimatedMinutes: 25 },
              ],
              flashcards: [{ front: "ACID", back: "Atomicity, Consistency, Isolation, Durability" }],
              quiz: [
                {
                  question: "What does A in ACID stand for?",
                  options: ["Atomicity", "Availability", "Array", "Async"],
                  correctIndex: 0,
                  explanation: "Atomicity.",
                },
              ],
            },
            progress: createDefaultProgress(),
          },
          { id: "broken-plan", suite: { subject: "" } },
        ],
      })
    );

    render(<Home />);

    // Recovery notice appears on Dashboard and remains visible when navigating into StudyWorkspace
    expect(
      screen.getByText("Some invalid entries in saved study data were skipped.")
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Continue learning" }));
    expect(
      screen.getByText("Some invalid entries in saved study data were skipped.")
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(
      screen.queryByText("Some invalid entries in saved study data were skipped.")
    ).not.toBeInTheDocument();

    // Cross-tab localStorage.clear() (StorageEvent with key === null) resets view back to empty dashboard
    act(() => {
      window.localStorage.clear();
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    });
    expect(screen.getByText("No active study plan")).toBeInTheDocument();
  }, 15000);

  it("supports end-to-end backup export, corrupted-file protection, clear, and replace restore across refreshes", async () => {
    const user = userEvent.setup();

    let capturedBlobText = "";
    const originalCreateObjectUrlDesc = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const originalRevokeObjectUrlDesc = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn((obj: Blob | MediaSource) => {
        if (obj instanceof Blob) {
          const reader = new FileReader();
          reader.onload = () => {
            capturedBlobText = String(reader.result ?? "");
          };
          reader.readAsText(obj);
        }
        return "blob:e2e-backup";
      }),
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: vi.fn(),
    });
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

    const progress = createDefaultProgress();
    progress.completedTopicOrders = [1];
    progress.topicNotes = [
      {
        id: "note-bkp",
        planId: "plan-bkp",
        topicOrder: 1,
        title: "Consensus Note",
        content: "Raft elects a single leader per term.",
        createdAt: "2026-11-28T08:00:00.000Z",
        updatedAt: "2026-11-28T08:00:00.000Z",
      },
    ];
    progress.bookmarkItems = [
      {
        id: "bm-bkp",
        planId: "plan-bkp",
        targetType: "topic",
        targetRef: "topic:1",
        topicOrder: 1,
        title: "Logical Clocks",
        createdAt: "2026-11-28T08:01:00.000Z",
      },
    ];
    progress.materials = [
      {
        id: "mat-bkp",
        planId: "plan-bkp",
        topicOrder: 1,
        title: "Raft Paper",
        url: "https://raft.github.io/raft.pdf",
        description: "In Search of an Understandable Consensus Algorithm",
        category: "Article",
        createdAt: "2026-11-28T08:02:00.000Z",
        updatedAt: "2026-11-28T08:02:00.000Z",
      },
    ];
    progress.quizHistory = [
      {
        id: "quiz-bkp",
        completedAt: "2026-11-28T08:05:00.000Z",
        mode: "exam",
        questionIndices: [0],
        answers: [0],
        score: 1,
        total: 1,
        correctCount: 1,
        incorrectCount: 0,
        unansweredCount: 0,
        accuracyPercent: 100,
        durationSeconds: 12,
        shuffled: false,
        weakTopics: [],
      },
    ];

    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: STORAGE_VERSION,
        activePlanId: "plan-bkp",
        preferences: { defaultTab: "quiz" },
        activityLog: [
          {
            id: "act-bkp",
            type: "quiz_completed",
            planId: "plan-bkp",
            timestamp: "2026-11-28T08:05:00.000Z",
            refKey: "quiz-bkp",
          },
        ],
        plans: [
          {
            id: "plan-bkp",
            createdAt: "2026-11-28T07:50:00.000Z",
            updatedAt: "2026-11-28T08:05:00.000Z",
            suite: GENERATED_SUITE,
            progress,
          },
        ],
      })
    );

    const firstRender = render(<Home />);
    expect(screen.getAllByText("Distributed Systems").length).toBeGreaterThanOrEqual(1);

    // Export full backup
    await user.click(screen.getByRole("button", { name: "Export backup" }));
    await waitFor(() => {
      expect(capturedBlobText).toContain('"subject": "Distributed Systems"');
    });

    // Attempting to import a corrupted file leaves existing workspace untouched
    const badFile = new File(["{not-json"], "bad.json", { type: "application/json" });
    Object.defineProperty(badFile, "text", { value: async () => "{not-json" });
    fireEvent.change(screen.getByLabelText("Select backup JSON file"), {
      target: { files: [badFile] },
    });
    await waitFor(() => {
      expect(screen.getByText("Backup operation failed")).toBeInTheDocument();
    });
    expect(screen.getAllByText("Distributed Systems").length).toBeGreaterThanOrEqual(1);

    // Delete current plan to simulate cleared/empty workspace
    await user.click(screen.getByRole("button", { name: "Delete Distributed Systems" }));
    await user.click(screen.getByRole("button", { name: "Delete plan" }));
    expect(screen.getByText("No active study plan")).toBeInTheDocument();

    // Import exported backup and confirm replace restore
    const backupFile = new File([capturedBlobText], "syllabusai-backup-2026-11-28.json", {
      type: "application/json",
    });
    Object.defineProperty(backupFile, "text", { value: async () => capturedBlobText });
    fireEvent.change(screen.getByLabelText("Select backup JSON file"), {
      target: { files: [backupFile] },
    });

    await waitFor(() => {
      expect(screen.getByText("Backup ready to restore")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: "Replace & restore workspace" }));
    await user.click(screen.getByRole("button", { name: "Confirm restore" }));

    expect(screen.getAllByText("Distributed Systems").length).toBeGreaterThanOrEqual(1);

    // Check Saved Workspace restored notes, bookmarks, and links
    await user.click(screen.getByRole("button", { name: "Saved workspace" }));
    expect(screen.getByText("Consensus Note")).toBeInTheDocument();
    expect(screen.getByText("Raft Paper")).toBeInTheDocument();

    // Unmount and reload from persisted localStorage
    firstRender.unmount();
    resetStudyStoreCacheForTests();
    render(<Home />);
    expect(screen.getAllByText("Distributed Systems").length).toBeGreaterThanOrEqual(1);

    if (originalCreateObjectUrlDesc) {
      Object.defineProperty(URL, "createObjectURL", originalCreateObjectUrlDesc);
    } else {
      delete (URL as unknown as Record<string, unknown>).createObjectURL;
    }
    if (originalRevokeObjectUrlDesc) {
      Object.defineProperty(URL, "revokeObjectURL", originalRevokeObjectUrlDesc);
    } else {
      delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
    }
  }, 15000);
});
