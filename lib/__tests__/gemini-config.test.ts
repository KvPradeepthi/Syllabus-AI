import { describe, expect, it } from "vitest";
import {
  GEMINI_MODELS,
  MAX_PASTE_CHARS,
  MAX_UPLOAD_BYTES,
  getGeminiModelLabel,
  validateBinaryFileSignature,
  validateStudySuite,
  validateStudyTextInput,
  validateUploadFile,
} from "@/lib/gemini-config";

describe("gemini-config", () => {
  describe("GEMINI_MODELS", () => {
    it("orders gemini-3.1-flash-lite first ahead of fallback models", () => {
      expect(GEMINI_MODELS.map((m) => m.id)).toEqual([
        "gemini-3.1-flash-lite",
        "gemini-3.8-flash",
        "gemini-3-flash-preview",
      ]);
    });
  });

  describe("getGeminiModelLabel", () => {
    it("returns the canonical label for configured models", () => {
      for (const model of GEMINI_MODELS) {
        expect(getGeminiModelLabel(model.id)).toBe(model.label);
      }
    });

    it("returns null when no model was recorded", () => {
      expect(getGeminiModelLabel(undefined)).toBeNull();
      expect(getGeminiModelLabel(null)).toBeNull();
      expect(getGeminiModelLabel("")).toBeNull();
    });

    it("falls back to the raw model id if an unrecognized id is stored", () => {
      expect(getGeminiModelLabel("gemini-custom")).toBe("gemini-custom");
    });
  });

  describe("validateUploadFile", () => {
    it("accepts PDF, markdown, text, and image files up to 4 MB", () => {
      expect(
        validateUploadFile({ name: "syllabus.pdf", type: "application/pdf", size: MAX_UPLOAD_BYTES })
      ).toEqual({ ok: true, mimeType: "application/pdf", isText: false });

      expect(
        validateUploadFile({ name: "notes.md", type: "", size: 512 })
      ).toEqual({ ok: true, mimeType: "text/markdown", isText: true });

      expect(
        validateUploadFile({ name: "slide.png", type: "image/png", size: 1024 })
      ).toEqual({ ok: true, mimeType: "image/png", isText: false });
    });

    it("rejects empty files", () => {
      const result = validateUploadFile({ name: "empty.pdf", type: "application/pdf", size: 0 });
      expect(result.ok).toBe(false);
    });

    it("rejects files larger than 4 MB", () => {
      const result = validateUploadFile({
        name: "huge.pdf",
        type: "application/pdf",
        size: MAX_UPLOAD_BYTES + 1,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("4 MB");
      }
    });

    it("rejects unsupported file extensions and MIME types", () => {
      const result = validateUploadFile({
        name: "archive.zip",
        type: "application/zip",
        size: 1024,
      });
      expect(result.ok).toBe(false);
      if (!result.ok) {
        expect(result.error).toContain("Unsupported file type");
      }
    });
  });

  describe("validateStudySuite", () => {
    it("accepts a valid StudySuite payload", () => {
      expect(
        validateStudySuite({
          subject: "Algorithms",
          timeline: [{ order: 1, topic: "Sorting", summary: "Compare O(n log n) sorts.", estimatedMinutes: 30 }],
          flashcards: [{ front: "Merge Sort", back: "Divide and conquer stable sort." }],
          quiz: [
            {
              question: "What is the average time complexity of Merge Sort?",
              options: ["O(n)", "O(n log n)", "O(n^2)", "O(log n)"],
              correctIndex: 1,
              explanation: "Merge Sort splits the array in half log n times and merges in O(n).",
            },
          ],
        })
      ).toBe(true);
    });

    it("rejects malformed quiz options or out-of-range correctIndex", () => {
      expect(
        validateStudySuite({
          subject: "Algorithms",
          timeline: [],
          flashcards: [],
          quiz: [
            {
              question: "Bad index?",
              options: ["A", "B"],
              correctIndex: 5,
              explanation: "Invalid",
            },
          ],
        })
      ).toBe(false);
    });

    it("rejects whitespace-only item fields and negative durations", () => {
      expect(
        validateStudySuite({
          subject: "Algorithms",
          timeline: [{ order: 1, topic: "   ", summary: "Summary", estimatedMinutes: 10 }],
          flashcards: [],
          quiz: [],
        })
      ).toBe(false);

      expect(
        validateStudySuite({
          subject: "Algorithms",
          timeline: [{ order: 1, topic: "Sorting", summary: "Summary", estimatedMinutes: -5 }],
          flashcards: [],
          quiz: [],
        })
      ).toBe(false);
    });
  });

  describe("validateStudyTextInput", () => {
    it("rejects empty or oversized pasted text", () => {
      expect(validateStudyTextInput("   \n\t ").ok).toBe(false);
      expect(validateStudyTextInput(123).ok).toBe(false);
      expect(validateStudyTextInput("x".repeat(MAX_PASTE_CHARS + 1)).ok).toBe(false);
      expect(validateStudyTextInput("  Valid syllabus text  ")).toEqual({
        ok: true,
        text: "Valid syllabus text",
      });
    });
  });

  describe("validateBinaryFileSignature & filename checks", () => {
    it("accepts valid PDF and PNG magic bytes and rejects spoofed files", () => {
      const pdfBytes = new TextEncoder().encode("%PDF-1.7\n...");
      expect(validateBinaryFileSignature(pdfBytes, "application/pdf").ok).toBe(true);

      const spoofedPdf = new TextEncoder().encode("<html><script>alert(1)</script></html>");
      expect(validateBinaryFileSignature(spoofedPdf, "application/pdf").ok).toBe(false);

      const pngBytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
      expect(validateBinaryFileSignature(pngBytes, "image/png").ok).toBe(true);

      const spoofedPng = new TextEncoder().encode("MZ-fake-executable");
      expect(validateBinaryFileSignature(spoofedPng, "image/png").ok).toBe(false);
    });

    it("rejects filenames with control characters", () => {
      expect(
        validateUploadFile({ name: "bad\u0000.pdf", type: "application/pdf", size: 128 }).ok
      ).toBe(false);
    });
  });
});
