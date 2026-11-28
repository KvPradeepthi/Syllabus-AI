import type { StudySuite } from "@/lib/types";

export type GeminiModelInfo = {
  id: string;
  label: string;
};

/**
 * Single source of truth for the primary Gemini model and fallback chain.
 * Order matters: the API route attempts each model sequentially on transient errors.
 */
export const GEMINI_MODELS: readonly GeminiModelInfo[] = [
  { id: "gemini-3.8-flash", label: "Google Gemini 3.8 Flash" },
  { id: "gemini-3.1-flash-lite", label: "Google Gemini 3.1 Flash Lite" },
  { id: "gemini-3-flash-preview", label: "Google Gemini 3 Flash Preview" },
] as const;

export function getGeminiModelLabel(modelId?: string | null): string | null {
  if (!modelId) return null;
  const match = GEMINI_MODELS.find((m) => m.id === modelId);
  return match ? match.label : modelId;
}

export const MAX_UPLOAD_MB = 4;
export const MAX_UPLOAD_BYTES = MAX_UPLOAD_MB * 1024 * 1024;
export const MAX_PASTE_CHARS = 120_000;
export const FILE_INPUT_ACCEPT = ".pdf,.txt,.md,image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif";

export type TextValidationResult =
  | { ok: true; text: string }
  | { ok: false; error: string };

export function validateStudyTextInput(raw: unknown): TextValidationResult {
  if (typeof raw !== "string") {
    return {
      ok: false,
      error: "Invalid text input. Please paste plain syllabus or lecture notes text.",
    };
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Please paste some syllabus or lecture notes before generating.",
    };
  }
  if (trimmed.length > MAX_PASTE_CHARS) {
    return {
      ok: false,
      error: `Text input is too long (${trimmed.length.toLocaleString()} characters). Maximum allowed is ${MAX_PASTE_CHARS.toLocaleString()} characters.`,
    };
  }
  return { ok: true, text: trimmed };
}

const TEXT_EXTENSIONS = [".txt", ".md"] as const;

const EXTENSION_MIME_MAP: Record<string, string> = {
  ".pdf": "application/pdf",
  ".txt": "text/plain",
  ".md": "text/markdown",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".heic": "image/heic",
  ".heif": "image/heif",
};

const ALLOWED_MIME_TYPES = new Set<string>(Object.values(EXTENSION_MIME_MAP));

function getFileExtension(filename: string): string {
  const lower = filename.toLowerCase().trim();
  const dotIndex = lower.lastIndexOf(".");
  return dotIndex >= 0 ? lower.slice(dotIndex) : "";
}

export type FileValidationResult =
  | { ok: true; mimeType: string; isText: boolean }
  | { ok: false; error: string };

export function validateUploadFile(file: {
  name?: string;
  type?: string;
  size: number;
}): FileValidationResult {
  const filename = file.name ?? "";
  if (/[\x00-\x1F\x7F]/.test(filename) || filename.length > 255) {
    return {
      ok: false,
      error: "Invalid file name. Please rename the file using standard characters and try again.",
    };
  }

  if (file.size <= 0) {
    return {
      ok: false,
      error: "The selected file is empty. Please choose a file with content or paste your text.",
    };
  }

  if (file.size > MAX_UPLOAD_BYTES) {
    return {
      ok: false,
      error: `File is too large (${(file.size / (1024 * 1024)).toFixed(1)} MB). Maximum inline upload size is ${MAX_UPLOAD_MB} MB.`,
    };
  }

  const ext = getFileExtension(file.name ?? "");
  const rawType = (file.type ?? "").toLowerCase().split(";")[0].trim();

  const resolvedMime =
    (rawType && ALLOWED_MIME_TYPES.has(rawType) ? rawType : undefined) ??
    (ext ? EXTENSION_MIME_MAP[ext] : undefined);

  if (!resolvedMime && rawType.startsWith("text/")) {
    return { ok: true, mimeType: rawType, isText: true };
  }

  if (!resolvedMime) {
    return {
      ok: false,
      error: "Unsupported file type. Please upload a PDF, TXT, MD, or image file (PNG, JPG, WEBP, GIF).",
    };
  }

  const isText =
    resolvedMime.startsWith("text/") ||
    TEXT_EXTENSIONS.some((textExt) => ext === textExt);

  return { ok: true, mimeType: resolvedMime, isText };
}

function startsWithAscii(bytes: Uint8Array, prefix: string, offset: number = 0): boolean {
  if (bytes.length < offset + prefix.length) return false;
  for (let i = 0; i < prefix.length; i += 1) {
    if (bytes[offset + i] !== prefix.charCodeAt(i)) return false;
  }
  return true;
}

export type BinarySignatureResult = { ok: true } | { ok: false; error: string };

/**
 * Verifies magic bytes on uploaded binary documents/images to prevent MIME or
 * extension spoofing (e.g. HTML/scripts/executables renamed to .pdf or .png).
 */
export function validateBinaryFileSignature(
  bytes: Uint8Array,
  mimeType: string
): BinarySignatureResult {
  if (bytes.length === 0) {
    return {
      ok: false,
      error: "The selected file is empty. Please choose a valid document or image.",
    };
  }

  if (mimeType === "application/pdf") {
    if (startsWithAscii(bytes, "%PDF-")) return { ok: true };
    return {
      ok: false,
      error: "The uploaded file does not appear to be a valid PDF document.",
    };
  }

  if (mimeType === "image/png") {
    const pngSig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (bytes.length >= pngSig.length && pngSig.every((b, idx) => bytes[idx] === b)) {
      return { ok: true };
    }
    return { ok: false, error: "The uploaded file does not appear to be a valid PNG image." };
  }

  if (mimeType === "image/jpeg") {
    if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return { ok: true };
    }
    return { ok: false, error: "The uploaded file does not appear to be a valid JPEG image." };
  }

  if (mimeType === "image/gif") {
    if (startsWithAscii(bytes, "GIF87a") || startsWithAscii(bytes, "GIF89a")) {
      return { ok: true };
    }
    return { ok: false, error: "The uploaded file does not appear to be a valid GIF image." };
  }

  if (mimeType === "image/webp") {
    if (startsWithAscii(bytes, "RIFF", 0) && startsWithAscii(bytes, "WEBP", 8)) {
      return { ok: true };
    }
    return { ok: false, error: "The uploaded file does not appear to be a valid WEBP image." };
  }

  if (mimeType === "image/heic" || mimeType === "image/heif") {
    if (startsWithAscii(bytes, "ftyp", 4)) {
      return { ok: true };
    }
    return { ok: false, error: "The uploaded file does not appear to be a valid HEIC/HEIF image." };
  }

  return { ok: true };
}

export function validateStudySuite(value: unknown): value is StudySuite {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Record<string, unknown>;

  if (typeof candidate.subject !== "string" || !candidate.subject.trim()) {
    return false;
  }

  if (!Array.isArray(candidate.timeline) || !Array.isArray(candidate.flashcards) || !Array.isArray(candidate.quiz)) {
    return false;
  }

  const timelineValid = candidate.timeline.every((item) => {
    if (!item || typeof item !== "object") return false;
    const t = item as Record<string, unknown>;
    const subtopicsValid =
      t.subtopics === undefined ||
      (Array.isArray(t.subtopics) && t.subtopics.every((s) => typeof s === "string"));
    return (
      typeof t.order === "number" &&
      Number.isFinite(t.order) &&
      typeof t.topic === "string" &&
      t.topic.trim().length > 0 &&
      typeof t.summary === "string" &&
      t.summary.trim().length > 0 &&
      typeof t.estimatedMinutes === "number" &&
      Number.isFinite(t.estimatedMinutes) &&
      t.estimatedMinutes >= 0 &&
      subtopicsValid
    );
  });

  const flashcardsValid = candidate.flashcards.every((card) => {
    if (!card || typeof card !== "object") return false;
    const c = card as Record<string, unknown>;
    return (
      typeof c.front === "string" &&
      c.front.trim().length > 0 &&
      typeof c.back === "string" &&
      c.back.trim().length > 0
    );
  });

  const quizValid = candidate.quiz.every((question) => {
    if (!question || typeof question !== "object") return false;
    const q = question as Record<string, unknown>;
    return (
      typeof q.question === "string" &&
      q.question.trim().length > 0 &&
      Array.isArray(q.options) &&
      q.options.length >= 2 &&
      q.options.every((opt) => typeof opt === "string" && opt.trim().length > 0) &&
      typeof q.correctIndex === "number" &&
      Number.isInteger(q.correctIndex) &&
      q.correctIndex >= 0 &&
      q.correctIndex < q.options.length &&
      typeof q.explanation === "string" &&
      q.explanation.trim().length > 0
    );
  });

  return timelineValid && flashcardsValid && quizValid;
}
