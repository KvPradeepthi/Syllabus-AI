export type FlashcardResponse = "didnt_know" | "almost" | "know_it";
export type FlashcardMasteryStatus = "new" | "learning" | "mastered";
export type FlashcardRevisionMode = "all" | "due" | "learning" | "mastered";

export type FlashcardReviewRecord = {
  reviewCount: number;
  lastReviewedAt: string | null;
  nextReviewAt: string | null;
  intervalMinutes: number;
  consecutiveSuccesses: number;
  masteryStatus: FlashcardMasteryStatus;
  latestResponse: FlashcardResponse | null;
};

export type SrsConfig = {
  retryMinutes: number;
  almostMinutes: number;
  knowItInitialMinutes: number;
  knowItMultiplier: number;
  maxIntervalMinutes: number;
  masteryConsecutiveThreshold: number;
};

export const MINUTES_PER_DAY = 24 * 60;

export const DEFAULT_SRS_CONFIG: SrsConfig = {
  retryMinutes: 10,
  almostMinutes: MINUTES_PER_DAY, // 1 day
  knowItInitialMinutes: 3 * MINUTES_PER_DAY, // 3 days
  knowItMultiplier: 2,
  maxIntervalMinutes: 90 * MINUTES_PER_DAY, // 90 days
  masteryConsecutiveThreshold: 2,
};

export type FlashcardMetrics = {
  total: number;
  due: number;
  learning: number;
  mastered: number;
  newCount: number;
  reviewedToday: number;
};

export function createEmptyCardReview(): FlashcardReviewRecord {
  return {
    reviewCount: 0,
    lastReviewedAt: null,
    nextReviewAt: null,
    intervalMinutes: 0,
    consecutiveSuccesses: 0,
    masteryStatus: "new",
    latestResponse: null,
  };
}

export function sanitizeCardReviewRecord(raw: unknown): FlashcardReviewRecord | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;

  const reviewCount =
    typeof record.reviewCount === "number" &&
    Number.isInteger(record.reviewCount) &&
    record.reviewCount >= 0
      ? record.reviewCount
      : null;

  const intervalMinutes =
    typeof record.intervalMinutes === "number" &&
    Number.isFinite(record.intervalMinutes) &&
    record.intervalMinutes >= 0
      ? record.intervalMinutes
      : null;

  const consecutiveSuccesses =
    typeof record.consecutiveSuccesses === "number" &&
    Number.isInteger(record.consecutiveSuccesses) &&
    record.consecutiveSuccesses >= 0
      ? record.consecutiveSuccesses
      : null;

  const masteryStatus =
    record.masteryStatus === "new" ||
    record.masteryStatus === "learning" ||
    record.masteryStatus === "mastered"
      ? record.masteryStatus
      : null;

  const latestResponse =
    record.latestResponse === null ||
    record.latestResponse === undefined ||
    record.latestResponse === "didnt_know" ||
    record.latestResponse === "almost" ||
    record.latestResponse === "know_it"
      ? (record.latestResponse ?? null)
      : null;

  if (
    reviewCount === null ||
    intervalMinutes === null ||
    consecutiveSuccesses === null ||
    masteryStatus === null
  ) {
    return null;
  }

  const lastReviewedAt =
    typeof record.lastReviewedAt === "string" && !Number.isNaN(Date.parse(record.lastReviewedAt))
      ? record.lastReviewedAt
      : null;

  const nextReviewAt =
    typeof record.nextReviewAt === "string" && !Number.isNaN(Date.parse(record.nextReviewAt))
      ? record.nextReviewAt
      : null;

  return {
    reviewCount,
    lastReviewedAt,
    nextReviewAt,
    intervalMinutes,
    consecutiveSuccesses,
    masteryStatus,
    latestResponse,
  };
}

export function calculateNextReview(
  current: FlashcardReviewRecord | undefined,
  response: FlashcardResponse,
  now: Date = new Date(),
  config: SrsConfig = DEFAULT_SRS_CONFIG
): FlashcardReviewRecord {
  const prev = current ?? createEmptyCardReview();
  const nowMs = now.getTime();
  const nowIso = new Date(nowMs).toISOString();

  let intervalMinutes = config.retryMinutes;
  let consecutiveSuccesses = 0;

  if (response === "didnt_know") {
    intervalMinutes = config.retryMinutes;
    consecutiveSuccesses = 0;
  } else if (response === "almost") {
    intervalMinutes = config.almostMinutes;
    consecutiveSuccesses = 0;
  } else {
    consecutiveSuccesses = prev.consecutiveSuccesses + 1;
    if (prev.consecutiveSuccesses === 0 || prev.intervalMinutes < config.knowItInitialMinutes) {
      intervalMinutes = config.knowItInitialMinutes;
    } else {
      intervalMinutes = Math.min(
        config.maxIntervalMinutes,
        Math.round(prev.intervalMinutes * config.knowItMultiplier)
      );
    }
  }

  const masteryStatus: FlashcardMasteryStatus =
    response === "know_it" && consecutiveSuccesses >= config.masteryConsecutiveThreshold
      ? "mastered"
      : "learning";

  const nextReviewAt = new Date(nowMs + intervalMinutes * 60_000).toISOString();

  return {
    reviewCount: prev.reviewCount + 1,
    lastReviewedAt: nowIso,
    nextReviewAt,
    intervalMinutes,
    consecutiveSuccesses,
    masteryStatus,
    latestResponse: response,
  };
}

export function isCardDue(
  record: FlashcardReviewRecord | undefined,
  now: Date = new Date()
): boolean {
  if (!record || record.reviewCount === 0 || !record.nextReviewAt) {
    return true;
  }
  const dueMs = Date.parse(record.nextReviewAt);
  if (Number.isNaN(dueMs)) {
    return true;
  }
  return dueMs <= now.getTime();
}

function getLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function isReviewedToday(
  record: FlashcardReviewRecord | undefined,
  now: Date = new Date()
): boolean {
  if (!record || !record.lastReviewedAt) return false;
  const parsed = new Date(record.lastReviewedAt);
  if (Number.isNaN(parsed.getTime())) return false;
  return getLocalDateKey(parsed) === getLocalDateKey(now);
}

export function computeFlashcardMetrics(
  cardCount: number,
  reviews: Record<string, FlashcardReviewRecord>,
  now: Date = new Date()
): FlashcardMetrics {
  let due = 0;
  let learning = 0;
  let mastered = 0;
  let newCount = 0;
  let reviewedToday = 0;

  for (let i = 0; i < cardCount; i += 1) {
    const record = reviews[String(i)];
    if (isCardDue(record, now)) {
      due += 1;
    }
    if (!record || record.reviewCount === 0 || record.masteryStatus === "new") {
      newCount += 1;
    } else if (record.masteryStatus === "mastered") {
      mastered += 1;
    } else {
      learning += 1;
    }

    if (isReviewedToday(record, now)) {
      reviewedToday += 1;
    }
  }

  return {
    total: cardCount,
    due,
    learning,
    mastered,
    newCount,
    reviewedToday,
  };
}

export function filterCardIndicesByMode(
  cardCount: number,
  reviews: Record<string, FlashcardReviewRecord>,
  mode: FlashcardRevisionMode,
  now: Date = new Date()
): number[] {
  const indices: number[] = [];
  for (let i = 0; i < cardCount; i += 1) {
    const record = reviews[String(i)];
    if (mode === "all") {
      indices.push(i);
    } else if (mode === "due") {
      if (isCardDue(record, now)) indices.push(i);
    } else if (mode === "learning") {
      if (record && record.reviewCount > 0 && record.masteryStatus === "learning") {
        indices.push(i);
      }
    } else if (mode === "mastered") {
      if (record && record.masteryStatus === "mastered") {
        indices.push(i);
      }
    }
  }
  return indices;
}

export function formatReviewInterval(intervalMinutes: number): string {
  if (intervalMinutes <= 0) return "Now";
  if (intervalMinutes < 60) return `${Math.round(intervalMinutes)}m`;
  if (intervalMinutes < MINUTES_PER_DAY) {
    const hours = Math.round(intervalMinutes / 60);
    return `${hours}h`;
  }
  const days = Math.round(intervalMinutes / MINUTES_PER_DAY);
  return days === 1 ? "1 day" : `${days} days`;
}

export function getEarliestNextReviewDate(
  cardCount: number,
  reviews: Record<string, FlashcardReviewRecord>,
  now: Date = new Date()
): Date | null {
  let earliestMs: number | null = null;
  const nowMs = now.getTime();

  for (let i = 0; i < cardCount; i += 1) {
    const record = reviews[String(i)];
    if (!record?.nextReviewAt) continue;
    const ms = Date.parse(record.nextReviewAt);
    if (Number.isNaN(ms) || ms <= nowMs) continue;
    if (earliestMs === null || ms < earliestMs) {
      earliestMs = ms;
    }
  }

  return earliestMs !== null ? new Date(earliestMs) : null;
}

export function shuffleIndices(indices: readonly number[], randomFn: () => number = Math.random): number[] {
  const copy = indices.slice();
  for (let i = copy.length - 1; i > 0; i -= 1) {
    const j = Math.floor(randomFn() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}
