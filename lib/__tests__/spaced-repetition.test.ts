import { describe, expect, it } from "vitest";
import {
  DEFAULT_SRS_CONFIG,
  MINUTES_PER_DAY,
  calculateNextReview,
  computeFlashcardMetrics,
  filterCardIndicesByMode,
  formatReviewInterval,
  isCardDue,
  isReviewedToday,
  sanitizeCardReviewRecord,
  shuffleIndices,
} from "@/lib/spaced-repetition";

describe("spaced-repetition engine", () => {
  it("calculates progressive intervals and mastery transitions", () => {
    const t0 = new Date("2026-11-27T10:00:00.000Z");

    // Didn't know -> short 10m retry, learning
    const r1 = calculateNextReview(undefined, "didnt_know", t0);
    expect(r1.intervalMinutes).toBe(DEFAULT_SRS_CONFIG.retryMinutes);
    expect(r1.consecutiveSuccesses).toBe(0);
    expect(r1.masteryStatus).toBe("learning");
    expect(r1.reviewCount).toBe(1);

    // Almost -> ~1 day, learning
    const r2 = calculateNextReview(r1, "almost", t0);
    expect(r2.intervalMinutes).toBe(MINUTES_PER_DAY);
    expect(r2.consecutiveSuccesses).toBe(0);
    expect(r2.masteryStatus).toBe("learning");

    // 1st Know it -> 3 days, still learning (needs 2 consecutive for mastery)
    const r3 = calculateNextReview(r2, "know_it", t0);
    expect(r3.intervalMinutes).toBe(3 * MINUTES_PER_DAY);
    expect(r3.consecutiveSuccesses).toBe(1);
    expect(r3.masteryStatus).toBe("learning");

    // 2nd consecutive Know it -> 6 days, mastered!
    const t1 = new Date("2026-11-30T10:00:00.000Z");
    const r4 = calculateNextReview(r3, "know_it", t1);
    expect(r4.intervalMinutes).toBe(6 * MINUTES_PER_DAY);
    expect(r4.consecutiveSuccesses).toBe(2);
    expect(r4.masteryStatus).toBe("mastered");

    // 3rd consecutive Know it -> 12 days, mastered
    const r5 = calculateNextReview(r4, "know_it", t1);
    expect(r5.intervalMinutes).toBe(12 * MINUTES_PER_DAY);
    expect(r5.masteryStatus).toBe("mastered");

    // Lapse (Almost) resets consecutive successes and demotes back to learning
    const r6 = calculateNextReview(r5, "almost", t1);
    expect(r6.consecutiveSuccesses).toBe(0);
    expect(r6.masteryStatus).toBe("learning");
    expect(r6.intervalMinutes).toBe(MINUTES_PER_DAY);
  });

  it("handles due-date boundaries and local day checks accurately", () => {
    const reviewedAt = new Date(2026, 10, 27, 10, 0, 0); // Nov 27, 2026 10:00 local
    const record = calculateNextReview(undefined, "almost", reviewedAt);
    const dueMs = Date.parse(record.nextReviewAt!);

    // New/unreviewed card is due
    expect(isCardDue(undefined, reviewedAt)).toBe(true);
    // 1ms before due -> not due
    expect(isCardDue(record, new Date(dueMs - 1))).toBe(false);
    // Exact boundary -> due
    expect(isCardDue(record, new Date(dueMs))).toBe(true);
    // Malformed nextReviewAt -> safely treated as due
    expect(isCardDue({ ...record, nextReviewAt: "not-a-date" }, reviewedAt)).toBe(true);

    // Reviewed today vs next local calendar day
    expect(isReviewedToday(record, new Date(2026, 10, 27, 23, 59, 0))).toBe(true);
    expect(isReviewedToday(record, new Date(2026, 10, 28, 0, 1, 0))).toBe(false);
  });

  it("computes genuine metrics and filters revision modes", () => {
    const now = new Date(2026, 10, 27, 12, 0, 0);
    const yesterday = new Date(2026, 10, 25, 12, 0, 0);

    // Card 0: never reviewed (new, due)
    // Card 1: reviewed today with Know it (learning, NOT due)
    const c1 = calculateNextReview(undefined, "know_it", now);
    // Card 2: reviewed 2 days ago with Almost (learning, DUE now!)
    const c2 = calculateNextReview(undefined, "almost", yesterday);
    // Card 3: mastered today (mastered, NOT due)
    const c3a = calculateNextReview(undefined, "know_it", yesterday);
    const c3b = calculateNextReview(c3a, "know_it", now);

    const reviews = { "1": c1, "2": c2, "3": c3b };

    expect(computeFlashcardMetrics(4, reviews, now)).toEqual({
      total: 4,
      due: 2, // card 0 + card 2
      learning: 2, // card 1 + card 2
      mastered: 1, // card 3
      newCount: 1, // card 0
      reviewedToday: 2, // card 1 + card 3
    });

    expect(filterCardIndicesByMode(4, reviews, "all", now)).toEqual([0, 1, 2, 3]);
    expect(filterCardIndicesByMode(4, reviews, "due", now)).toEqual([0, 2]);
    expect(filterCardIndicesByMode(4, reviews, "learning", now)).toEqual([1, 2]);
    expect(filterCardIndicesByMode(4, reviews, "mastered", now)).toEqual([3]);
  });

  it("sanitizes invalid review records and formats intervals", () => {
    expect(sanitizeCardReviewRecord(null)).toBeNull();
    expect(sanitizeCardReviewRecord({ reviewCount: -1 })).toBeNull();
    expect(sanitizeCardReviewRecord({ reviewCount: 1, masteryStatus: "bogus" })).toBeNull();

    const valid = sanitizeCardReviewRecord({
      reviewCount: 2,
      lastReviewedAt: "bad-date",
      nextReviewAt: "2026-11-30T00:00:00.000Z",
      intervalMinutes: 1440,
      consecutiveSuccesses: 1,
      masteryStatus: "learning",
      latestResponse: "almost",
    });
    expect(valid).not.toBeNull();
    expect(valid?.lastReviewedAt).toBeNull();
    expect(valid?.nextReviewAt).toBe("2026-11-30T00:00:00.000Z");

    expect(formatReviewInterval(10)).toBe("10m");
    expect(formatReviewInterval(1440)).toBe("1 day");
    expect(formatReviewInterval(3 * 1440)).toBe("3 days");

    const shuffled = shuffleIndices([0, 1, 2, 3], () => 0.25);
    expect(shuffled.slice().sort((a, b) => a - b)).toEqual([0, 1, 2, 3]);
  });
});
