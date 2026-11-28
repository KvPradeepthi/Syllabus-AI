import type { Flashcard, QuizQuestion, StudySuite, TimelineItem } from "@/lib/types";

export type BookmarkTargetType = "topic" | "flashcard" | "quiz";
export type MaterialCategory = "Article" | "Video" | "Documentation" | "Paper" | "Other";

export const MATERIAL_CATEGORIES: readonly MaterialCategory[] = [
  "Article",
  "Video",
  "Documentation",
  "Paper",
  "Other",
] as const;

export type TopicNoteRecord = {
  id: string;
  planId: string;
  topicOrder: number;
  title: string;
  content: string;
  createdAt: string;
  updatedAt: string;
};

export type BookmarkRecord = {
  id: string;
  planId: string;
  targetType: BookmarkTargetType;
  targetRef: string;
  title: string;
  subtitle?: string;
  topicOrder?: number;
  fallbackIndex?: number;
  createdAt: string;
};

export type StudyMaterialRecord = {
  id: string;
  planId: string;
  topicOrder: number | null;
  title: string;
  url: string;
  description: string;
  category: MaterialCategory;
  createdAt: string;
  updatedAt: string;
};

/**
 * Deterministic FNV-1a 32-bit hash for creating stable content fingerprints
 * independent of shuffle order or array positions.
 */
export function hashContent(input: string): string {
  const normalized = input.trim().toLowerCase().replace(/\s+/g, " ");
  let hash = 0x811c9dc5;
  for (let i = 0; i < normalized.length; i += 1) {
    hash ^= normalized.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

export function getTopicBookmarkRef(order: number): string {
  return `topic:${order}`;
}

export function getFlashcardBookmarkRef(card: Flashcard): string {
  return `flashcard:${hashContent(`${card.front}::${card.back}`)}`;
}

export function getQuizBookmarkRef(question: QuizQuestion): string {
  return `quiz:${hashContent(question.question)}`;
}

export function resolveTopicOrderFromBookmark(
  bookmark: BookmarkRecord,
  timeline: readonly TimelineItem[]
): number | null {
  if (bookmark.targetType !== "topic") return null;
  if (typeof bookmark.topicOrder === "number" && timeline.some((t) => t.order === bookmark.topicOrder)) {
    return bookmark.topicOrder;
  }
  const match = bookmark.targetRef.match(/^topic:(-?\d+)$/);
  if (match) {
    const order = Number(match[1]);
    if (timeline.some((t) => t.order === order)) return order;
  }
  return null;
}

export function resolveFlashcardIndexFromBookmark(
  bookmark: BookmarkRecord,
  flashcards: readonly Flashcard[]
): number | null {
  if (bookmark.targetType !== "flashcard") return null;

  // Prefer stable content match so shuffling/reordering never breaks bookmarks
  const contentMatch = flashcards.findIndex(
    (card) => getFlashcardBookmarkRef(card) === bookmark.targetRef
  );
  if (contentMatch !== -1) return contentMatch;

  if (
    typeof bookmark.fallbackIndex === "number" &&
    bookmark.fallbackIndex >= 0 &&
    bookmark.fallbackIndex < flashcards.length
  ) {
    return bookmark.fallbackIndex;
  }
  return null;
}

export function resolveQuizIndexFromBookmark(
  bookmark: BookmarkRecord,
  questions: readonly QuizQuestion[]
): number | null {
  if (bookmark.targetType !== "quiz") return null;

  const contentMatch = questions.findIndex(
    (q) => getQuizBookmarkRef(q) === bookmark.targetRef
  );
  if (contentMatch !== -1) return contentMatch;

  if (
    typeof bookmark.fallbackIndex === "number" &&
    bookmark.fallbackIndex >= 0 &&
    bookmark.fallbackIndex < questions.length
  ) {
    return bookmark.fallbackIndex;
  }
  return null;
}

export type UrlValidationResult =
  | { ok: true; normalizedUrl: string }
  | { ok: false; error: string };

export function validateResourceUrl(rawUrl: string): UrlValidationResult {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: "Please enter a URL." };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: "Please enter a valid URL starting with https:// or http://.",
    };
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    return {
      ok: false,
      error: "Only http:// and https:// URLs are allowed for external resources.",
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: "URLs containing embedded usernames or passwords are not allowed.",
    };
  }

  if (!parsed.hostname) {
    return { ok: false, error: "URL must include a valid host name." };
  }

  return { ok: true, normalizedUrl: parsed.toString() };
}

/**
 * Reconstructs a BookmarkRecord from a legacy string reference (e.g. "topic:1",
 * "flashcard:<hash>", "quiz:<hash>") when structured bookmarkItems are missing.
 */
export function recoverBookmarkRecordFromRef(
  ref: string,
  planId: string,
  suite: StudySuite,
  createdAt: string
): BookmarkRecord | null {
  const trimmed = ref.trim();
  if (!trimmed) return null;

  const topicMatch = trimmed.match(/^topic:(-?\d+)$/);
  if (topicMatch) {
    const order = Number(topicMatch[1]);
    const topic = suite.timeline.find((t) => t.order === order);
    if (!topic) return null;
    return {
      id: `legacy-bm-topic-${order}`,
      planId,
      targetType: "topic",
      targetRef: getTopicBookmarkRef(order),
      title: topic.topic,
      subtitle: `${topic.estimatedMinutes}m topic`,
      topicOrder: order,
      createdAt,
    };
  }

  if (trimmed.startsWith("flashcard:")) {
    const idx = suite.flashcards.findIndex((card) => getFlashcardBookmarkRef(card) === trimmed);
    if (idx === -1) return null;
    const card = suite.flashcards[idx];
    return {
      id: `legacy-bm-card-${hashContent(trimmed)}`,
      planId,
      targetType: "flashcard",
      targetRef: trimmed,
      title: card.front,
      subtitle: card.back,
      fallbackIndex: idx,
      createdAt,
    };
  }

  if (trimmed.startsWith("quiz:")) {
    const idx = suite.quiz.findIndex((q) => getQuizBookmarkRef(q) === trimmed);
    if (idx === -1) return null;
    const question = suite.quiz[idx];
    return {
      id: `legacy-bm-quiz-${hashContent(trimmed)}`,
      planId,
      targetType: "quiz",
      targetRef: trimmed,
      title: question.question,
      subtitle: `${question.options.length} options`,
      fallbackIndex: idx,
      createdAt,
    };
  }

  return null;
}

export function createRecordId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function sanitizeTopicNoteRecord(
  raw: unknown,
  planId: string,
  validOrders: ReadonlySet<number>
): TopicNoteRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;

  if (typeof r.id !== "string" || !r.id.trim()) return null;
  if (typeof r.topicOrder !== "number" || !Number.isInteger(r.topicOrder) || !validOrders.has(r.topicOrder)) {
    return null;
  }
  if (typeof r.content !== "string") return null;

  const title = typeof r.title === "string" ? r.title : "";
  if (!title.trim() && !r.content.trim()) return null;

  const nowIso = new Date().toISOString();
  const createdAt =
    typeof r.createdAt === "string" && !Number.isNaN(Date.parse(r.createdAt))
      ? r.createdAt
      : nowIso;
  const updatedAt =
    typeof r.updatedAt === "string" && !Number.isNaN(Date.parse(r.updatedAt))
      ? r.updatedAt
      : createdAt;

  return {
    id: r.id,
    planId,
    topicOrder: r.topicOrder,
    title,
    content: r.content,
    createdAt,
    updatedAt,
  };
}

export function sanitizeBookmarkRecord(
  raw: unknown,
  planId: string,
  suite: StudySuite
): BookmarkRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;

  if (typeof r.id !== "string" || !r.id.trim()) return null;
  if (r.targetType !== "topic" && r.targetType !== "flashcard" && r.targetType !== "quiz") {
    return null;
  }
  if (typeof r.targetRef !== "string" || !r.targetRef.trim()) return null;
  if (typeof r.title !== "string" || !r.title.trim()) return null;

  const createdAt =
    typeof r.createdAt === "string" && !Number.isNaN(Date.parse(r.createdAt))
      ? r.createdAt
      : new Date().toISOString();

  const subtitle = typeof r.subtitle === "string" && r.subtitle.trim() ? r.subtitle : undefined;
  const topicOrder =
    typeof r.topicOrder === "number" && Number.isInteger(r.topicOrder)
      ? r.topicOrder
      : undefined;
  const fallbackIndex =
    typeof r.fallbackIndex === "number" && Number.isInteger(r.fallbackIndex) && r.fallbackIndex >= 0
      ? r.fallbackIndex
      : undefined;

  const candidate: BookmarkRecord = {
    id: r.id,
    planId,
    targetType: r.targetType,
    targetRef: r.targetRef,
    title: r.title,
    ...(subtitle ? { subtitle } : {}),
    ...(topicOrder !== undefined ? { topicOrder } : {}),
    ...(fallbackIndex !== undefined ? { fallbackIndex } : {}),
    createdAt,
  };

  if (candidate.targetType === "topic") {
    if (resolveTopicOrderFromBookmark(candidate, suite.timeline) === null) return null;
  } else if (candidate.targetType === "flashcard") {
    if (resolveFlashcardIndexFromBookmark(candidate, suite.flashcards) === null) return null;
  } else if (candidate.targetType === "quiz") {
    if (resolveQuizIndexFromBookmark(candidate, suite.quiz) === null) return null;
  }

  return candidate;
}

export function sanitizeStudyMaterialRecord(
  raw: unknown,
  planId: string,
  validOrders: ReadonlySet<number>
): StudyMaterialRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;

  if (typeof r.id !== "string" || !r.id.trim()) return null;
  if (typeof r.title !== "string" || !r.title.trim()) return null;
  if (typeof r.url !== "string") return null;

  const urlCheck = validateResourceUrl(r.url);
  if (!urlCheck.ok) return null;

  const category: MaterialCategory = MATERIAL_CATEGORIES.includes(r.category as MaterialCategory)
    ? (r.category as MaterialCategory)
    : "Other";

  const topicOrder =
    typeof r.topicOrder === "number" && Number.isInteger(r.topicOrder) && validOrders.has(r.topicOrder)
      ? r.topicOrder
      : null;

  const nowIso = new Date().toISOString();
  const createdAt =
    typeof r.createdAt === "string" && !Number.isNaN(Date.parse(r.createdAt))
      ? r.createdAt
      : nowIso;
  const updatedAt =
    typeof r.updatedAt === "string" && !Number.isNaN(Date.parse(r.updatedAt))
      ? r.updatedAt
      : createdAt;

  return {
    id: r.id,
    planId,
    topicOrder,
    title: r.title.trim(),
    url: urlCheck.normalizedUrl,
    description: typeof r.description === "string" ? r.description : "",
    category,
    createdAt,
    updatedAt,
  };
}
