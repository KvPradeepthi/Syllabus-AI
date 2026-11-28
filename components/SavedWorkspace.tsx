"use client";

import { useMemo, useState } from "react";
import {
  Badge,
  Button,
  Card,
  ConfirmationDialog,
  EmptyState,
  Input,
  Modal,
  Select,
  Skeleton,
  Textarea,
} from "@/components/ui";
import type { StoredStudyPlan, StudyTab } from "@/lib/storage";
import {
  MATERIAL_CATEGORIES,
  resolveFlashcardIndexFromBookmark,
  resolveQuizIndexFromBookmark,
  resolveTopicOrderFromBookmark,
  validateResourceUrl,
  type BookmarkRecord,
  type MaterialCategory,
  type StudyMaterialRecord,
  type TopicNoteRecord,
} from "@/lib/workspace";

export type WorkspaceCategoryFilter =
  | "all"
  | "notes"
  | "topic_bookmarks"
  | "flashcard_bookmarks"
  | "quiz_bookmarks"
  | "materials";

export type WorkspaceSort = "updated" | "created" | "alpha";

export type WorkspaceNavigationTarget = {
  planId: string;
  tab: StudyTab;
  topicOrder?: number;
  cardIndex?: number;
  questionIndex?: number;
};

export type SavedWorkspaceProps = {
  hydrated: boolean;
  plans: readonly StoredStudyPlan[];
  activePlan: StoredStudyPlan | null;
  onBackToDashboard: () => void;
  onGenerateNew: () => void;
  onNavigateToTarget: (target: WorkspaceNavigationTarget) => void;
  onSaveTopicNote: (
    planId: string,
    input: { id?: string; topicOrder: number; title: string; content: string }
  ) => void;
  onDeleteTopicNote: (planId: string, noteId: string) => void;
  onRemoveBookmark: (planId: string, bookmarkId: string) => void;
  onSaveMaterial: (
    planId: string,
    input: {
      id?: string;
      topicOrder: number | null;
      title: string;
      url: string;
      description: string;
      category: MaterialCategory;
    }
  ) => void;
  onDeleteMaterial: (planId: string, materialId: string) => void;
};

type UnifiedItem =
  | {
      kind: "note";
      id: string;
      plan: StoredStudyPlan;
      note: TopicNoteRecord;
      title: string;
      searchText: string;
      updatedMs: number;
      createdMs: number;
    }
  | {
      kind: "bookmark";
      id: string;
      plan: StoredStudyPlan;
      bookmark: BookmarkRecord;
      title: string;
      searchText: string;
      updatedMs: number;
      createdMs: number;
    }
  | {
      kind: "material";
      id: string;
      plan: StoredStudyPlan;
      material: StudyMaterialRecord;
      title: string;
      searchText: string;
      updatedMs: number;
      createdMs: number;
    };

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Saved recently";
  return d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function SavedWorkspace({
  hydrated,
  plans,
  activePlan,
  onBackToDashboard,
  onGenerateNew,
  onNavigateToTarget,
  onSaveTopicNote,
  onDeleteTopicNote,
  onRemoveBookmark,
  onSaveMaterial,
  onDeleteMaterial,
}: SavedWorkspaceProps) {
  const [category, setCategory] = useState<WorkspaceCategoryFilter>("all");
  const [planFilter, setPlanFilter] = useState<string>("all");
  const [sortBy, setSortBy] = useState<WorkspaceSort>("updated");
  const [searchQuery, setSearchQuery] = useState("");

  // Note editing modal state
  const [editingNote, setEditingNote] = useState<TopicNoteRecord | null>(null);
  const [noteTitleDraft, setNoteTitleDraft] = useState("");
  const [noteContentDraft, setNoteContentDraft] = useState("");

  // Material add/edit modal state
  const [materialModalOpen, setMaterialModalOpen] = useState(false);
  const [editingMaterial, setEditingMaterial] = useState<StudyMaterialRecord | null>(null);
  const [matPlanId, setMatPlanId] = useState("");
  const [matTopicOrder, setMatTopicOrder] = useState<string>("none");
  const [matTitle, setMatTitle] = useState("");
  const [matUrl, setMatUrl] = useState("");
  const [matDescription, setMatDescription] = useState("");
  const [matCategory, setMatCategory] = useState<MaterialCategory>("Article");
  const [matError, setMatError] = useState<string | null>(null);

  // Delete confirmation state
  const [pendingDelete, setPendingDelete] = useState<
    | { type: "note"; planId: string; id: string; label: string }
    | { type: "material"; planId: string; id: string; label: string }
    | null
  >(null);

  const allItems = useMemo<UnifiedItem[]>(() => {
    const items: UnifiedItem[] = [];
    for (const plan of plans) {
      for (const note of plan.progress.topicNotes) {
        const topic = plan.suite.timeline.find((t) => t.order === note.topicOrder);
        items.push({
          kind: "note",
          id: note.id,
          plan,
          note,
          title: note.title || topic?.topic || `Topic ${note.topicOrder}`,
          searchText: `${note.title} ${note.content} ${topic?.topic ?? ""} ${plan.suite.subject}`.toLowerCase(),
          updatedMs: Date.parse(note.updatedAt) || 0,
          createdMs: Date.parse(note.createdAt) || 0,
        });
      }

      for (const bookmark of plan.progress.bookmarkItems) {
        items.push({
          kind: "bookmark",
          id: bookmark.id,
          plan,
          bookmark,
          title: bookmark.title,
          searchText: `${bookmark.title} ${bookmark.subtitle ?? ""} ${plan.suite.subject}`.toLowerCase(),
          updatedMs: Date.parse(bookmark.createdAt) || 0,
          createdMs: Date.parse(bookmark.createdAt) || 0,
        });
      }

      for (const material of plan.progress.materials) {
        const topic =
          material.topicOrder !== null
            ? plan.suite.timeline.find((t) => t.order === material.topicOrder)
            : null;
        items.push({
          kind: "material",
          id: material.id,
          plan,
          material,
          title: material.title,
          searchText: `${material.title} ${material.description} ${material.url} ${material.category} ${topic?.topic ?? ""} ${plan.suite.subject}`.toLowerCase(),
          updatedMs: Date.parse(material.updatedAt) || 0,
          createdMs: Date.parse(material.createdAt) || 0,
        });
      }
    }
    return items;
  }, [plans]);

  const counts = useMemo(() => {
    const scoped =
      planFilter === "all" ? allItems : allItems.filter((item) => item.plan.id === planFilter);
    return {
      all: scoped.length,
      notes: scoped.filter((i) => i.kind === "note").length,
      topic_bookmarks: scoped.filter(
        (i) => i.kind === "bookmark" && i.bookmark.targetType === "topic"
      ).length,
      flashcard_bookmarks: scoped.filter(
        (i) => i.kind === "bookmark" && i.bookmark.targetType === "flashcard"
      ).length,
      quiz_bookmarks: scoped.filter(
        (i) => i.kind === "bookmark" && i.bookmark.targetType === "quiz"
      ).length,
      materials: scoped.filter((i) => i.kind === "material").length,
    };
  }, [allItems, planFilter]);

  const visibleItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();

    return allItems
      .filter((item) => {
        if (planFilter !== "all" && item.plan.id !== planFilter) return false;
        if (category === "notes" && item.kind !== "note") return false;
        if (
          category === "topic_bookmarks" &&
          !(item.kind === "bookmark" && item.bookmark.targetType === "topic")
        ) {
          return false;
        }
        if (
          category === "flashcard_bookmarks" &&
          !(item.kind === "bookmark" && item.bookmark.targetType === "flashcard")
        ) {
          return false;
        }
        if (
          category === "quiz_bookmarks" &&
          !(item.kind === "bookmark" && item.bookmark.targetType === "quiz")
        ) {
          return false;
        }
        if (category === "materials" && item.kind !== "material") return false;
        if (query && !item.searchText.includes(query)) return false;
        return true;
      })
      .slice()
      .sort((a, b) => {
        if (sortBy === "alpha") return a.title.localeCompare(b.title);
        if (sortBy === "created") return b.createdMs - a.createdMs;
        return b.updatedMs - a.updatedMs;
      });
  }, [allItems, category, planFilter, searchQuery, sortBy]);

  if (!hydrated) {
    return (
      <section aria-label="Loading saved workspace" className="max-w-5xl mx-auto w-full px-6 py-10 space-y-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-24" />
        <Skeleton className="h-64" />
      </section>
    );
  }

  function openAddMaterialModal() {
    const defaultPlan = activePlan ?? plans[0];
    if (!defaultPlan) return;
    setEditingMaterial(null);
    setMatPlanId(defaultPlan.id);
    setMatTopicOrder("none");
    setMatTitle("");
    setMatUrl("");
    setMatDescription("");
    setMatCategory("Article");
    setMatError(null);
    setMaterialModalOpen(true);
  }

  function openEditMaterialModal(material: StudyMaterialRecord) {
    setEditingMaterial(material);
    setMatPlanId(material.planId);
    setMatTopicOrder(material.topicOrder !== null ? String(material.topicOrder) : "none");
    setMatTitle(material.title);
    setMatUrl(material.url);
    setMatDescription(material.description);
    setMatCategory(material.category);
    setMatError(null);
    setMaterialModalOpen(true);
  }

  function handleSaveMaterial() {
    if (!matTitle.trim()) {
      setMatError("Please enter a resource title.");
      return;
    }
    const urlCheck = validateResourceUrl(matUrl);
    if (!urlCheck.ok) {
      setMatError(urlCheck.error);
      return;
    }
    const targetPlan = plans.find((p) => p.id === matPlanId) ?? plans[0];
    if (!targetPlan) return;

    const parsedOrder = matTopicOrder === "none" ? null : Number(matTopicOrder);
    const safeTopicOrder =
      parsedOrder !== null &&
      Number.isInteger(parsedOrder) &&
      targetPlan.suite.timeline.some((t) => t.order === parsedOrder)
        ? parsedOrder
        : null;

    if (
      !editingMaterial &&
      targetPlan.progress.materials.some(
        (m) => m.url === urlCheck.normalizedUrl && m.topicOrder === safeTopicOrder
      )
    ) {
      setMatError("This resource link is already saved for the selected study plan and topic.");
      return;
    }

    onSaveMaterial(targetPlan.id, {
      id: editingMaterial?.id,
      topicOrder: safeTopicOrder,
      title: matTitle.trim(),
      url: urlCheck.normalizedUrl,
      description: matDescription.trim(),
      category: matCategory,
    });
    setMaterialModalOpen(false);
  }

  function handleOpenBookmark(plan: StoredStudyPlan, bookmark: BookmarkRecord) {
    if (bookmark.targetType === "topic") {
      const order = resolveTopicOrderFromBookmark(bookmark, plan.suite.timeline);
      onNavigateToTarget({
        planId: plan.id,
        tab: "timeline",
        topicOrder: order ?? undefined,
      });
    } else if (bookmark.targetType === "flashcard") {
      const idx = resolveFlashcardIndexFromBookmark(bookmark, plan.suite.flashcards);
      onNavigateToTarget({
        planId: plan.id,
        tab: "flashcards",
        cardIndex: idx ?? undefined,
      });
    } else {
      const idx = resolveQuizIndexFromBookmark(bookmark, plan.suite.quiz);
      onNavigateToTarget({
        planId: plan.id,
        tab: "quiz",
        questionIndex: idx ?? undefined,
      });
    }
  }

  const selectedMaterialPlan = plans.find((p) => p.id === matPlanId) ?? plans[0] ?? null;

  const filterButtons: Array<{ id: WorkspaceCategoryFilter; label: string; count: number }> = [
    { id: "all", label: "All", count: counts.all },
    { id: "notes", label: "Notes", count: counts.notes },
    { id: "topic_bookmarks", label: "Topics", count: counts.topic_bookmarks },
    { id: "flashcard_bookmarks", label: "Flashcards", count: counts.flashcard_bookmarks },
    { id: "quiz_bookmarks", label: "Quiz", count: counts.quiz_bookmarks },
    { id: "materials", label: "Resources", count: counts.materials },
  ];

  return (
    <div className="max-w-5xl mx-auto w-full px-4 sm:px-6 py-8 sm:py-10 space-y-8">
      <header className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-ink-line/70">
        <div className="space-y-1.5">
          <p className="font-mono text-xs tracking-widest text-highlighter uppercase">
            SyllabusAI · Personal Workspace
          </p>
          <h1 className="font-display text-3xl font-semibold text-paper">
            Saved Notes, Bookmarks &amp; Resources
          </h1>
          <p className="text-sm text-paper-dim">
            Search and revisit your topic notes, bookmarked study items, and external reading links.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {plans.length > 0 && (
            <Button variant="primary" size="md" onClick={openAddMaterialModal}>
              + Add resource
            </Button>
          )}
          <Button variant="outline" size="md" onClick={onBackToDashboard}>
            ← Dashboard
          </Button>
        </div>
      </header>

      {plans.length === 0 ? (
        <EmptyState
          title="No study plans yet"
          description="Generate a study plan first to take topic notes, bookmark flashcards or quiz questions, and save reference resources."
          action={
            <Button variant="primary" onClick={onGenerateNew}>
              Generate study plan
            </Button>
          }
        />
      ) : (
        <>
          {/* Search, Plan, Sort & Category Controls */}
          <div className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              <Input
                aria-label="Search saved workspace"
                placeholder="Search notes, bookmarks, or links..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                rightAdornment={
                  searchQuery ? (
                    <button
                      type="button"
                      aria-label="Clear search"
                      onClick={() => setSearchQuery("")}
                      className="font-mono text-xs text-paper-dim hover:text-paper cursor-pointer rounded px-1.5 py-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter"
                    >
                      Clear
                    </button>
                  ) : undefined
                }
              />
              <Select
                aria-label="Filter by study plan"
                value={planFilter}
                onChange={(e) => setPlanFilter(e.target.value)}
                options={[
                  { value: "all", label: `All study plans (${plans.length})` },
                  ...plans.map((p) => ({ value: p.id, label: p.suite.subject })),
                ]}
              />
              <Select
                aria-label="Sort saved items"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as WorkspaceSort)}
                options={[
                  { value: "updated", label: "Recently updated" },
                  { value: "created", label: "Recently saved" },
                  { value: "alpha", label: "Alphabetical (A–Z)" },
                ]}
              />
            </div>

            <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by category">
              {filterButtons.map((btn) => (
                <button
                  key={btn.id}
                  type="button"
                  aria-pressed={category === btn.id}
                  onClick={() => setCategory(btn.id)}
                  className={`min-h-9 sm:min-h-8 font-mono text-xs uppercase tracking-wide px-3.5 py-1.5 rounded-[var(--radius-pill)] border transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter ${
                    category === btn.id
                      ? "bg-highlighter text-ink border-highlighter font-medium"
                      : "border-ink-line text-paper-dim hover:border-paper-dim hover:text-paper"
                  }`}
                >
                  {btn.label} ({btn.count})
                </button>
              ))}
            </div>
          </div>

          {visibleItems.length === 0 ? (
            <EmptyState
              title={
                allItems.length === 0
                  ? "Your saved workspace is empty"
                  : "No matching saved items"
              }
              description={
                allItems.length === 0
                  ? "Write notes inside any Timeline topic, bookmark important flashcards or quiz questions, or add a study resource link."
                  : "Try clearing your search or switching category/plan filters."
              }
              action={
                allItems.length === 0 ? (
                  <div className="flex flex-wrap justify-center gap-2">
                    {activePlan && (
                      <Button
                        variant="secondary"
                        size="sm"
                        onClick={() =>
                          onNavigateToTarget({ planId: activePlan.id, tab: "timeline" })
                        }
                      >
                        Go to active plan
                      </Button>
                    )}
                    <Button variant="primary" size="sm" onClick={openAddMaterialModal}>
                      + Add resource
                    </Button>
                  </div>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setCategory("all");
                      setPlanFilter("all");
                      setSearchQuery("");
                    }}
                  >
                    Reset filters
                  </Button>
                )
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {visibleItems.map((item) => {
                if (item.kind === "note") {
                  const topic = item.plan.suite.timeline.find(
                    (t) => t.order === item.note.topicOrder
                  );
                  return (
                    <Card key={item.id} padding="md" className="flex flex-col justify-between gap-3">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge variant="accent">Note</Badge>
                          <span className="font-mono text-[11px] text-paper-dim">
                            Updated {formatDateTime(item.note.updatedAt)}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-semibold text-paper">
                          {item.title}
                        </h3>
                        <p className="font-mono text-[11px] text-paper-dim">
                          {item.plan.suite.subject}
                          {topic ? ` · ${topic.topic}` : ""}
                        </p>
                        <p className="text-sm text-paper-dim whitespace-pre-wrap leading-relaxed line-clamp-4">
                          {item.note.content}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-ink-line/60">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() =>
                            onNavigateToTarget({
                              planId: item.plan.id,
                              tab: "timeline",
                              topicOrder: item.note.topicOrder,
                            })
                          }
                        >
                          Open topic →
                        </Button>
                        <div className="flex items-center gap-1.5">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setEditingNote(item.note);
                              setNoteTitleDraft(item.note.title);
                              setNoteContentDraft(item.note.content);
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() =>
                              setPendingDelete({
                                type: "note",
                                planId: item.plan.id,
                                id: item.note.id,
                                label: item.title,
                              })
                            }
                          >
                            Delete
                          </Button>
                        </div>
                      </div>
                    </Card>
                  );
                }

                if (item.kind === "bookmark") {
                  const typeLabel =
                    item.bookmark.targetType === "topic"
                      ? "Topic bookmark"
                      : item.bookmark.targetType === "flashcard"
                        ? "Flashcard bookmark"
                        : "Quiz bookmark";
                  return (
                    <Card key={item.id} padding="md" className="flex flex-col justify-between gap-3">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Badge variant="success">{typeLabel}</Badge>
                          <span className="font-mono text-[11px] text-paper-dim">
                            Saved {formatDateTime(item.bookmark.createdAt)}
                          </span>
                        </div>
                        <h3 className="font-display text-base font-semibold text-paper">
                          {item.bookmark.title}
                        </h3>
                        <p className="font-mono text-[11px] text-paper-dim">
                          {item.plan.suite.subject}
                        </p>
                        {item.bookmark.subtitle && (
                          <p className="text-sm text-paper-dim leading-relaxed line-clamp-3">
                            {item.bookmark.subtitle}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-ink-line/60">
                        <Button
                          variant="secondary"
                          size="sm"
                          onClick={() => handleOpenBookmark(item.plan, item.bookmark)}
                        >
                          {item.bookmark.targetType === "topic"
                            ? "Open topic →"
                            : item.bookmark.targetType === "flashcard"
                              ? "Open card →"
                              : "Open question →"}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onRemoveBookmark(item.plan.id, item.bookmark.id)}
                        >
                          Remove
                        </Button>
                      </div>
                    </Card>
                  );
                }

                const topic =
                  item.material.topicOrder !== null
                    ? item.plan.suite.timeline.find((t) => t.order === item.material.topicOrder)
                    : null;

                return (
                  <Card key={item.id} padding="md" className="flex flex-col justify-between gap-3">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Badge variant="outline">{item.material.category}</Badge>
                        <span className="font-mono text-[11px] text-paper-dim">
                          Updated {formatDateTime(item.material.updatedAt)}
                        </span>
                      </div>
                      <h3 className="font-display text-base font-semibold text-paper">
                        {item.material.title}
                      </h3>
                      <p className="font-mono text-[11px] text-paper-dim break-all">
                        {item.plan.suite.subject}
                        {topic ? ` · ${topic.topic}` : ""}
                      </p>
                      {item.material.description && (
                        <p className="text-sm text-paper-dim leading-relaxed">
                          {item.material.description}
                        </p>
                      )}
                      <p className="font-mono text-xs text-teal truncate">{item.material.url}</p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-ink-line/60">
                      <a
                        href={item.material.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Open link: ${item.material.title} (opens in new tab)`}
                        className="inline-flex items-center justify-center min-h-9 sm:min-h-8 px-3 rounded-[var(--radius-sm)] bg-ink-raised border border-ink-line text-xs font-body text-paper hover:bg-ink-hover hover:border-paper-dim/60 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-highlighter"
                      >
                        Open link <span aria-hidden="true" className="ml-1">↗</span>
                      </a>
                      <div className="flex items-center gap-1.5">
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => openEditMaterialModal(item.material)}
                        >
                          Edit
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() =>
                            setPendingDelete({
                              type: "material",
                              planId: item.plan.id,
                              id: item.material.id,
                              label: item.material.title,
                            })
                          }
                        >
                          Delete
                        </Button>
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* Edit Note Modal */}
      <Modal
        open={editingNote !== null}
        onClose={() => setEditingNote(null)}
        title="Edit topic note"
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setEditingNote(null)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!noteTitleDraft.trim() && !noteContentDraft.trim()}
              onClick={() => {
                if (editingNote) {
                  onSaveTopicNote(editingNote.planId, {
                    id: editingNote.id,
                    topicOrder: editingNote.topicOrder,
                    title: noteTitleDraft.trim() || "Topic Note",
                    content: noteContentDraft,
                  });
                }
                setEditingNote(null);
              }}
            >
              Save changes
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input
            label="Title"
            value={noteTitleDraft}
            onChange={(e) => setNoteTitleDraft(e.target.value)}
          />
          <Textarea
            label="Content"
            rows={5}
            value={noteContentDraft}
            onChange={(e) => setNoteContentDraft(e.target.value)}
          />
        </div>
      </Modal>

      {/* Add/Edit Study Material Modal */}
      <Modal
        open={materialModalOpen}
        onClose={() => setMaterialModalOpen(false)}
        title={editingMaterial ? "Edit study resource" : "Add study resource"}
        description="Save external articles, docs, papers, or videos linked to your study plans."
        footer={
          <>
            <Button variant="outline" size="sm" onClick={() => setMaterialModalOpen(false)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" onClick={handleSaveMaterial}>
              {editingMaterial ? "Save resource" : "Add resource"}
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {!editingMaterial && plans.length > 1 && (
            <Select
              label="Study plan"
              value={matPlanId}
              onChange={(e) => {
                setMatPlanId(e.target.value);
                setMatTopicOrder("none");
              }}
              options={plans.map((p) => ({ value: p.id, label: p.suite.subject }))}
            />
          )}
          {selectedMaterialPlan && (
            <Select
              label="Associated topic (optional)"
              value={matTopicOrder}
              onChange={(e) => setMatTopicOrder(e.target.value)}
              options={[
                { value: "none", label: "General plan resource" },
                ...selectedMaterialPlan.suite.timeline.map((t) => ({
                  value: String(t.order),
                  label: t.topic,
                })),
              ]}
            />
          )}
          <Input
            label="Title"
            placeholder="e.g. Raft Paper (Ongaro & Ousterhout)"
            value={matTitle}
            onChange={(e) => {
              setMatTitle(e.target.value);
              if (matError) setMatError(null);
            }}
          />
          <Input
            label="URL"
            type="url"
            placeholder="https://raft.github.io/raft.pdf"
            value={matUrl}
            error={matError ?? undefined}
            onChange={(e) => {
              setMatUrl(e.target.value);
              if (matError) setMatError(null);
            }}
          />
          <Select
            label="Category"
            value={matCategory}
            onChange={(e) => setMatCategory(e.target.value as MaterialCategory)}
            options={MATERIAL_CATEGORIES.map((c) => ({ value: c, label: c }))}
          />
          <Textarea
            label="Description (optional)"
            placeholder="Why this resource is helpful..."
            rows={3}
            value={matDescription}
            onChange={(e) => setMatDescription(e.target.value)}
          />
        </div>
      </Modal>

      <ConfirmationDialog
        open={pendingDelete !== null}
        title={pendingDelete?.type === "note" ? "Delete note?" : "Delete resource?"}
        description={
          pendingDelete
            ? `Remove "${pendingDelete.label}"? This cannot be undone.`
            : ""
        }
        confirmLabel="Delete"
        variant="danger"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            if (pendingDelete.type === "note") {
              onDeleteTopicNote(pendingDelete.planId, pendingDelete.id);
            } else {
              onDeleteMaterial(pendingDelete.planId, pendingDelete.id);
            }
          }
          setPendingDelete(null);
        }}
      />
    </div>
  );
}
