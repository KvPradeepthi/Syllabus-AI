import {
  STORAGE_VERSION,
  parseStoreJson,
  type SyllabusStoreState,
} from "@/lib/storage";

export const BACKUP_FORMAT = "syllabusai-backup" as const;
export const BACKUP_SCHEMA_VERSION = 1;
export const MAX_BACKUP_BYTES = 10 * 1024 * 1024; // 10 MB

export type BackupCounts = {
  plans: number;
  topics: number;
  flashcards: number;
  quizQuestions: number;
  notes: number;
  bookmarks: number;
  materials: number;
  quizAttempts: number;
  activityEvents: number;
};

export type SyllabusBackupMetadata = {
  format: typeof BACKUP_FORMAT;
  backupVersion: number;
  storageVersion: number;
  exportedAt: string;
  appName: "SyllabusAI";
  counts: BackupCounts;
};

export type SyllabusBackupEnvelope = {
  meta: SyllabusBackupMetadata;
  data: SyllabusStoreState;
};

export type BackupValidationResult =
  | {
      ok: true;
      meta: SyllabusBackupMetadata;
      state: SyllabusStoreState;
      warning: string | null;
      skippedPlans: number;
    }
  | {
      ok: false;
      error: string;
    };

const DANGEROUS_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Recursively clones plain JSON data while stripping prototype-pollution keys.
 */
export function stripDangerousKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => stripDangerousKeys(item));
  }
  if (value && typeof value === "object") {
    const clean: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (DANGEROUS_KEYS.has(key)) continue;
      clean[key] = stripDangerousKeys(val);
    }
    return clean;
  }
  return value;
}

export function computeBackupCounts(state: SyllabusStoreState): BackupCounts {
  let topics = 0;
  let flashcards = 0;
  let quizQuestions = 0;
  let notes = 0;
  let bookmarks = 0;
  let materials = 0;
  let quizAttempts = 0;

  for (const plan of state.plans) {
    topics += plan.suite.timeline.length;
    flashcards += plan.suite.flashcards.length;
    quizQuestions += plan.suite.quiz.length;
    notes += plan.progress.topicNotes.length;
    bookmarks += plan.progress.bookmarkItems.length;
    materials += plan.progress.materials.length;
    quizAttempts += plan.progress.quizHistory.length;
  }

  return {
    plans: state.plans.length,
    topics,
    flashcards,
    quizQuestions,
    notes,
    bookmarks,
    materials,
    quizAttempts,
    activityEvents: state.activityLog.length,
  };
}

export function getBackupFilename(now: Date = new Date()): string {
  const safeDate = Number.isNaN(now.getTime()) ? new Date() : now;
  const year = safeDate.getFullYear();
  const month = String(safeDate.getMonth() + 1).padStart(2, "0");
  const day = String(safeDate.getDate()).padStart(2, "0");
  return `syllabusai-backup-${year}-${month}-${day}.json`;
}

export function createBackupEnvelope(
  state: SyllabusStoreState,
  now: Date = new Date()
): SyllabusBackupEnvelope {
  const safeDate = Number.isNaN(now.getTime()) ? new Date() : now;
  const sanitized = parseStoreJson(JSON.stringify(state)).state;

  return {
    meta: {
      format: BACKUP_FORMAT,
      backupVersion: BACKUP_SCHEMA_VERSION,
      storageVersion: STORAGE_VERSION,
      exportedAt: safeDate.toISOString(),
      appName: "SyllabusAI",
      counts: computeBackupCounts(sanitized),
    },
    data: sanitized,
  };
}

export function serializeBackup(
  state: SyllabusStoreState,
  now: Date = new Date()
): string {
  return JSON.stringify(createBackupEnvelope(state, now), null, 2);
}

export function validateAndParseBackup(
  rawJson: string,
  byteSize?: number
): BackupValidationResult {
  const effectiveBytes =
    typeof byteSize === "number" ? byteSize : new TextEncoder().encode(rawJson).byteLength;

  if (effectiveBytes <= 0 || !rawJson.trim()) {
    return {
      ok: false,
      error: "The selected backup file is empty.",
    };
  }

  if (effectiveBytes > MAX_BACKUP_BYTES) {
    return {
      ok: false,
      error: `Backup file is too large (${(effectiveBytes / (1024 * 1024)).toFixed(1)} MB). Maximum supported size is 10 MB.`,
    };
  }

  let parsedRaw: unknown;
  try {
    parsedRaw = JSON.parse(rawJson);
  } catch {
    return {
      ok: false,
      error: "Invalid JSON syntax. Please select a valid SyllabusAI JSON backup file.",
    };
  }

  const parsed = stripDangerousKeys(parsedRaw);
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return {
      ok: false,
      error: "Invalid backup format: expected a SyllabusAI JSON backup object.",
    };
  }

  const root = parsed as Record<string, unknown>;
  const rawMeta = root.meta;
  const rawData = root.data;

  if (!rawMeta || typeof rawMeta !== "object" || Array.isArray(rawMeta)) {
    return {
      ok: false,
      error: "Invalid backup file: missing backup metadata (`meta`).",
    };
  }

  const metaRecord = rawMeta as Record<string, unknown>;
  if (metaRecord.format !== BACKUP_FORMAT) {
    return {
      ok: false,
      error: "Unrecognized backup format. Please select a file exported from SyllabusAI.",
    };
  }

  if (
    typeof metaRecord.backupVersion !== "number" ||
    !Number.isInteger(metaRecord.backupVersion) ||
    metaRecord.backupVersion < 1 ||
    metaRecord.backupVersion > BACKUP_SCHEMA_VERSION
  ) {
    return {
      ok: false,
      error: `Unsupported backup version (${String(metaRecord.backupVersion)}).`,
    };
  }

  if (
    typeof metaRecord.storageVersion !== "number" ||
    !Number.isInteger(metaRecord.storageVersion) ||
    metaRecord.storageVersion < 0 ||
    metaRecord.storageVersion > STORAGE_VERSION
  ) {
    return {
      ok: false,
      error: `Unsupported backup storage version (${String(metaRecord.storageVersion)}).`,
    };
  }

  if (
    typeof metaRecord.exportedAt !== "string" ||
    Number.isNaN(Date.parse(metaRecord.exportedAt))
  ) {
    return {
      ok: false,
      error: "Invalid backup metadata: missing or invalid export timestamp.",
    };
  }

  if (!rawData || typeof rawData !== "object" || Array.isArray(rawData)) {
    return {
      ok: false,
      error: "Invalid backup file: missing backup payload (`data`).",
    };
  }

  const dataRecord = rawData as Record<string, unknown>;
  if (
    typeof dataRecord.version !== "number" ||
    !Number.isInteger(dataRecord.version) ||
    dataRecord.version < 0 ||
    dataRecord.version > STORAGE_VERSION
  ) {
    return {
      ok: false,
      error: `Unsupported data schema version (${String(dataRecord.version)}) inside backup.`,
    };
  }

  if (!Array.isArray(dataRecord.plans)) {
    return {
      ok: false,
      error: "Invalid backup data: `plans` must be an array.",
    };
  }

  if (
    dataRecord.activePlanId !== undefined &&
    dataRecord.activePlanId !== null &&
    typeof dataRecord.activePlanId !== "string"
  ) {
    return {
      ok: false,
      error: "Invalid backup data: `activePlanId` must be a string or null.",
    };
  }

  if (
    dataRecord.preferences !== undefined &&
    (dataRecord.preferences === null ||
      typeof dataRecord.preferences !== "object" ||
      Array.isArray(dataRecord.preferences))
  ) {
    return {
      ok: false,
      error: "Invalid backup data: `preferences` has an unexpected type.",
    };
  }

  if (dataRecord.activityLog !== undefined && !Array.isArray(dataRecord.activityLog)) {
    return {
      ok: false,
      error: "Invalid backup data: `activityLog` must be an array.",
    };
  }

  const normalizedLoad = parseStoreJson(JSON.stringify(dataRecord));
  const incomingPlanCount = dataRecord.plans.length;
  const validPlanCount = normalizedLoad.state.plans.length;
  const skippedPlans = Math.max(0, incomingPlanCount - validPlanCount);

  if (incomingPlanCount > 0 && validPlanCount === 0) {
    return {
      ok: false,
      error:
        "The selected backup contains no valid study plans. Your current workspace was left unchanged.",
    };
  }

  let warning: string | null = null;
  if (skippedPlans > 0) {
    warning = `${skippedPlans} invalid or duplicate study ${
      skippedPlans === 1 ? "plan was" : "plans were"
    } skipped during validation.`;
  } else if (normalizedLoad.recoveredFromError && normalizedLoad.errorMessage) {
    warning = normalizedLoad.errorMessage;
  }

  return {
    ok: true,
    meta: {
      format: BACKUP_FORMAT,
      backupVersion: metaRecord.backupVersion,
      storageVersion: normalizedLoad.state.version,
      exportedAt: metaRecord.exportedAt,
      appName: "SyllabusAI",
      counts: computeBackupCounts(normalizedLoad.state),
    },
    state: normalizedLoad.state,
    warning,
    skippedPlans,
  };
}
