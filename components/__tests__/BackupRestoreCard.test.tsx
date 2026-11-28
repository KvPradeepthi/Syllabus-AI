import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BackupRestoreCard } from "@/components/BackupRestoreCard";
import { createBackupEnvelope } from "@/lib/backup";
import {
  STORAGE_VERSION,
  createDefaultProgress,
  type SyllabusStoreState,
} from "@/lib/storage";

function makeSampleState(): SyllabusStoreState {
  const progress = createDefaultProgress();
  progress.topicNotes = [
    {
      id: "note-1",
      planId: "plan-1",
      topicOrder: 1,
      title: "Key Point",
      content: "Remember invariant",
      createdAt: "2026-11-28T09:00:00.000Z",
      updatedAt: "2026-11-28T09:00:00.000Z",
    },
  ];
  progress.bookmarkItems = [
    {
      id: "bm-1",
      planId: "plan-1",
      targetType: "topic",
      targetRef: "topic:1",
      topicOrder: 1,
      title: "Graphs",
      createdAt: "2026-11-28T09:00:00.000Z",
    },
  ];
  progress.quizHistory = [
    {
      id: "q-1",
      completedAt: "2026-11-28T09:10:00.000Z",
      mode: "practice",
      questionIndices: [0],
      answers: [0],
      score: 1,
      total: 1,
      correctCount: 1,
      incorrectCount: 0,
      unansweredCount: 0,
      accuracyPercent: 100,
      durationSeconds: 15,
      shuffled: false,
      weakTopics: [],
    },
  ];

  return {
    version: STORAGE_VERSION,
    activePlanId: "plan-1",
    preferences: { defaultTab: "timeline" },
    activityLog: [],
    plans: [
      {
        id: "plan-1",
        createdAt: "2026-11-28T08:00:00.000Z",
        updatedAt: "2026-11-28T09:10:00.000Z",
        suite: {
          subject: "Algorithms",
          timeline: [
            { order: 1, topic: "Graphs", summary: "BFS and DFS.", estimatedMinutes: 40 },
          ],
          flashcards: [{ front: "BFS queue", back: "FIFO queue" }],
          quiz: [
            {
              question: "Which structure does BFS use?",
              options: ["Queue", "Stack", "Heap", "Trie"],
              correctIndex: 0,
              explanation: "BFS explores level by level using a FIFO queue.",
            },
          ],
        },
        progress,
      },
    ],
  };
}

function makeJsonFile(content: string, name = "backup.json"): File {
  const file = new File([content], name, { type: "application/json" });
  Object.defineProperty(file, "text", {
    value: async () => content,
  });
  return file;
}

describe("BackupRestoreCard", () => {
  const originalCreateObjectUrlDesc = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
  const originalRevokeObjectUrlDesc = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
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
  });

  it("exports backup as a dated JSON download and displays confirmation status", async () => {
    const user = userEvent.setup();
    const state = makeSampleState();
    const createObjectUrlSpy = vi.fn(() => "blob:syllabus-backup");
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, "createObjectURL", {
      configurable: true,
      writable: true,
      value: createObjectUrlSpy,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      configurable: true,
      writable: true,
      value: revokeObjectUrlSpy,
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => {});

    render(
      <BackupRestoreCard
        currentPlansCount={1}
        onExportBackup={() => createBackupEnvelope(state)}
        onRestoreBackup={() => ({ ok: true })}
      />
    );

    await user.click(screen.getByRole("button", { name: "Export backup" }));

    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:syllabus-backup");
    expect(screen.getByRole("status")).toHaveTextContent(
      /Exported 1 study plan to syllabusai-backup-\d{4}-\d{2}-\d{2}\.json\./
    );
  });

  it("rejects invalid JSON backups without opening confirmation or calling restore", async () => {
    const onRestoreBackup = vi.fn(() => ({ ok: true }));
    render(
      <BackupRestoreCard
        currentPlansCount={1}
        onExportBackup={() => createBackupEnvelope(makeSampleState())}
        onRestoreBackup={onRestoreBackup}
      />
    );

    const fileInput = screen.getByLabelText("Select backup JSON file") as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [makeJsonFile("{corrupted-json", "broken.json")] },
    });

    await waitFor(() => {
      expect(screen.getByText("Backup operation failed")).toBeInTheDocument();
    });
    expect(
      screen.getByText("Invalid JSON syntax. Please select a valid SyllabusAI JSON backup file.")
    ).toBeInTheDocument();
    expect(onRestoreBackup).not.toHaveBeenCalled();
  });

  it("previews valid backup metadata and requires explicit confirmation before replacing state", async () => {
    const user = userEvent.setup();
    const envelope = createBackupEnvelope(makeSampleState(), new Date("2026-11-28T10:00:00.000Z"));
    const onRestoreBackup = vi.fn(() => ({ ok: true }));

    render(
      <BackupRestoreCard
        currentPlansCount={2}
        onExportBackup={() => envelope}
        onRestoreBackup={onRestoreBackup}
      />
    );

    const fileInput = screen.getByLabelText("Select backup JSON file") as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [makeJsonFile(JSON.stringify(envelope), "syllabusai-backup-2026-11-28.json")] },
    });

    await waitFor(() => {
      expect(screen.getByText("Backup ready to restore")).toBeInTheDocument();
    });
    expect(screen.getByText("syllabusai-backup-2026-11-28.json")).toBeInTheDocument();
    expect(onRestoreBackup).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Replace & restore workspace" }));
    expect(screen.getByText("Replace current workspace data?")).toBeInTheDocument();

    // Cancel first to verify state stays untouched
    await user.click(screen.getByRole("button", { name: "Keep current data" }));
    expect(onRestoreBackup).not.toHaveBeenCalled();

    // Re-open and confirm restore
    await user.click(screen.getByRole("button", { name: "Replace & restore workspace" }));
    await user.click(screen.getByRole("button", { name: "Confirm restore" }));

    expect(onRestoreBackup).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toHaveTextContent(
      "Restored 1 study plan from syllabusai-backup-2026-11-28.json."
    );
  });

  it("shows an error and keeps backup ready when storage write fails during restore", async () => {
    const user = userEvent.setup();
    const envelope = createBackupEnvelope(makeSampleState());
    const onRestoreBackup = vi.fn(() => ({
      ok: false,
      error: "Browser storage quota exceeded. Existing data preserved.",
    }));

    render(
      <BackupRestoreCard
        currentPlansCount={1}
        onExportBackup={() => envelope}
        onRestoreBackup={onRestoreBackup}
      />
    );

    const fileInput = screen.getByLabelText("Select backup JSON file") as HTMLInputElement;
    fireEvent.change(fileInput, {
      target: { files: [makeJsonFile(JSON.stringify(envelope), "restore-fail.json")] },
    });

    await waitFor(() => {
      expect(screen.getByText("Backup ready to restore")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Replace & restore workspace" }));
    await user.click(screen.getByRole("button", { name: "Confirm restore" }));

    expect(screen.getByText("Backup operation failed")).toBeInTheDocument();
    expect(
      screen.getByText("Browser storage quota exceeded. Existing data preserved.")
    ).toBeInTheDocument();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
