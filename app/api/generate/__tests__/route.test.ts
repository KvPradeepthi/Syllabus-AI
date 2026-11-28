// @vitest-environment node

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { MAX_PASTE_CHARS, MAX_UPLOAD_BYTES } from "@/lib/gemini-config";
import { RATE_LIMIT_MAX_REQUESTS, resetRateLimitStoreForTests } from "@/lib/rate-limit";

const generateContentMock = vi.fn();

vi.mock("@google/genai", () => {
  return {
    GoogleGenAI: class {
      models = {
        generateContent: generateContentMock,
      };
    },
    Type: {
      OBJECT: "OBJECT",
      STRING: "STRING",
      ARRAY: "ARRAY",
      INTEGER: "INTEGER",
    },
  };
});

import { POST } from "@/app/api/generate/route";

function makeFormRequest(fields: Record<string, string | File>): NextRequest {
  const formData = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    formData.append(key, value);
  }
  return new NextRequest("http://localhost:3000/api/generate", {
    method: "POST",
    body: formData,
  });
}

const VALID_SUITE = {
  subject: "Linear Algebra",
  timeline: [
    { order: 1, topic: "Vectors", summary: "Review basis and span.", estimatedMinutes: 25 },
  ],
  flashcards: [{ front: "Eigenvalue", back: "Scalar factor of an eigenvector." }],
  quiz: [
    {
      question: "What does det(A) = 0 imply?",
      options: ["Singular matrix", "Identity matrix", "Orthogonal matrix", "Diagonal matrix"],
      correctIndex: 0,
      explanation: "A zero determinant means the matrix is not invertible.",
    },
  ],
};

describe("POST /api/generate", () => {
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    process.env.GEMINI_API_KEY = "test-api-key";
    generateContentMock.mockReset();
    resetRateLimitStoreForTests();
  });

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.GEMINI_API_KEY;
    } else {
      process.env.GEMINI_API_KEY = originalKey;
    }
  });

  it("returns 500 when GEMINI_API_KEY is missing", async () => {
    delete process.env.GEMINI_API_KEY;
    const res = await POST(makeFormRequest({ text: "Notes" }));
    expect(res.status).toBe(500);
  });

  it("returns 400 for whitespace-only text", async () => {
    const res = await POST(makeFormRequest({ text: "   \n\t  " }));
    expect(res.status).toBe(400);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("returns 400 when file exceeds 4 MB", async () => {
    const bigFile = new File([new Uint8Array(MAX_UPLOAD_BYTES + 1)], "big.pdf", {
      type: "application/pdf",
    });
    const res = await POST(makeFormRequest({ file: bigFile }));
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: string };
    expect(body.error).toContain("4 MB");
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("returns 400 for unsupported file types", async () => {
    const zipFile = new File(["PK"], "notes.zip", { type: "application/zip" });
    const res = await POST(makeFormRequest({ file: zipFile }));
    expect(res.status).toBe(400);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("succeeds directly on primary gemini-3.1-flash-lite without fallback", async () => {
    generateContentMock.mockResolvedValueOnce({ text: JSON.stringify(VALID_SUITE) });

    const res = await POST(makeFormRequest({ text: "Week 1: Vector spaces" }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { subject: string; modelUsed: string };
    expect(body.subject).toBe("Linear Algebra");
    expect(body.modelUsed).toBe("gemini-3.1-flash-lite");
    expect(generateContentMock).toHaveBeenCalledTimes(1);
    expect(generateContentMock.mock.calls[0][0].model).toBe("gemini-3.1-flash-lite");
  });

  it("falls back on transient 503 error to gemini-3.8-flash and reports actual modelUsed", async () => {
    generateContentMock
      .mockRejectedValueOnce({ status: 503, message: "Service unavailable" })
      .mockResolvedValueOnce({ text: JSON.stringify(VALID_SUITE) });

    const res = await POST(makeFormRequest({ text: "Week 1: Vector spaces" }));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { subject: string; modelUsed: string };
    expect(body.subject).toBe("Linear Algebra");
    expect(body.modelUsed).toBe("gemini-3.8-flash");
    expect(generateContentMock).toHaveBeenCalledTimes(2);
    expect(generateContentMock.mock.calls.map((c) => c[0].model)).toEqual([
      "gemini-3.1-flash-lite",
      "gemini-3.8-flash",
    ]);
  });

  it("falls back across timeout errors to secondary/preview models and returns 504 on complete timeout", async () => {
    generateContentMock
      .mockRejectedValueOnce({ status: 504, message: "Model request timed out." })
      .mockRejectedValueOnce({ status: 504, message: "Model request timed out." })
      .mockResolvedValueOnce({ text: JSON.stringify(VALID_SUITE) });

    const fallbackRes = await POST(makeFormRequest({ text: "Week 1: Vector spaces" }));
    expect(fallbackRes.status).toBe(200);
    const fallbackBody = (await fallbackRes.json()) as { modelUsed: string };
    expect(fallbackBody.modelUsed).toBe("gemini-3-flash-preview");
    expect(generateContentMock.mock.calls.map((c) => c[0].model)).toEqual([
      "gemini-3.1-flash-lite",
      "gemini-3.8-flash",
      "gemini-3-flash-preview",
    ]);

    generateContentMock.mockReset();
    generateContentMock.mockRejectedValue({ status: 504, message: "Model request timed out." });
    const failRes = await POST(makeFormRequest({ text: "Week 1: Vector spaces" }));
    expect(failRes.status).toBe(504);
    expect(generateContentMock).toHaveBeenCalledTimes(3);
  });

  it("does not retry non-retryable 400 errors across fallback models", async () => {
    generateContentMock.mockRejectedValueOnce({ status: 400, message: "Invalid document" });

    const res = await POST(makeFormRequest({ text: "Week 1: Vector spaces" }));
    expect(res.status).toBe(400);
    expect(generateContentMock).toHaveBeenCalledTimes(1);
  });

  it("returns 502 when Gemini returns an invalid study suite schema", async () => {
    generateContentMock.mockResolvedValueOnce({ text: JSON.stringify({ subject: "Broken" }) });

    const res = await POST(makeFormRequest({ text: "Week 1: Vector spaces" }));
    expect(res.status).toBe(502);
  });

  it("returns 400 for malformed non-multipart request bodies without calling Gemini", async () => {
    const req = new NextRequest("http://localhost:3000/api/generate", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{bad",
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("returns 400 when pasted text exceeds MAX_PASTE_CHARS", async () => {
    const oversized = "a".repeat(MAX_PASTE_CHARS + 10);
    const res = await POST(makeFormRequest({ text: oversized }));
    expect(res.status).toBe(400);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("does not leak raw SDK details on 401/403 authentication errors and stops retries", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      generateContentMock.mockRejectedValueOnce({
        status: 401,
        message: "API key AIzaSecretLeak invalid at internal/client.ts",
      });

      const res = await POST(makeFormRequest({ text: "Week 1: Vector spaces" }));
      expect(res.status).toBe(502);
      const body = (await res.json()) as { error: string };
      expect(body.error).not.toContain("AIzaSecretLeak");
      expect(body.error).not.toContain("internal/client.ts");
      expect(JSON.stringify(warnSpy.mock.calls)).not.toContain("AIzaSecretLeak");
      expect(JSON.stringify(errSpy.mock.calls)).not.toContain("AIzaSecretLeak");
      expect(generateContentMock).toHaveBeenCalledTimes(1);
    } finally {
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });

  it("returns 429 cleanly after fallback chain hits rate limits", async () => {
    generateContentMock.mockRejectedValue({ status: 429, message: "Resource exhausted" });

    const res = await POST(makeFormRequest({ text: "Week 1: Vector spaces" }));
    expect(res.status).toBe(429);
    expect(generateContentMock).toHaveBeenCalledTimes(3);
  });

  it("returns 502 when Gemini returns malformed non-JSON text", async () => {
    generateContentMock.mockResolvedValueOnce({ text: "{not json" });

    const res = await POST(makeFormRequest({ text: "Week 1: Vector spaces" }));
    expect(res.status).toBe(502);
  });

  it("rejects MIME-spoofed PDF uploads before calling Gemini", async () => {
    const fakePdf = new File(["<html>not a pdf</html>"], "notes.pdf", { type: "application/pdf" });
    const res = await POST(makeFormRequest({ file: fakePdf }));
    expect(res.status).toBe(400);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("rejects multi-file uploads and oversized Content-Length headers early", async () => {
    const fd = new FormData();
    fd.append("file", new File(["hello"], "a.txt", { type: "text/plain" }));
    fd.append("file", new File(["world"], "b.txt", { type: "text/plain" }));
    const multiRes = await POST(
      new NextRequest("http://localhost:3000/api/generate", { method: "POST", body: fd })
    );
    expect(multiRes.status).toBe(400);

    const largeReq = new NextRequest("http://localhost:3000/api/generate", {
      method: "POST",
      headers: { "content-length": String(MAX_UPLOAD_BYTES + 2 * 1024 * 1024) },
      body: new FormData(),
    });
    const largeRes = await POST(largeReq);
    expect(largeRes.status).toBe(413);
    expect(generateContentMock).not.toHaveBeenCalled();
  });

  it("enforces per-IP rate limiting with 429 and Retry-After header", async () => {
    const prevVercel = process.env.VERCEL;
    process.env.VERCEL = "1";
    try {
      generateContentMock.mockResolvedValue({ text: JSON.stringify(VALID_SUITE) });

      for (let i = 0; i < RATE_LIMIT_MAX_REQUESTS; i += 1) {
        const fd = new FormData();
        fd.append("text", "Syllabus topic");
        const req = new NextRequest("http://localhost:3000/api/generate", {
          method: "POST",
          headers: { "x-vercel-forwarded-for": "198.51.100.42" },
          body: fd,
        });
        const okRes = await POST(req);
        expect(okRes.status).toBe(200);
      }

      const fd = new FormData();
      fd.append("text", "One too many");
      const blockedReq = new NextRequest("http://localhost:3000/api/generate", {
        method: "POST",
        headers: { "x-vercel-forwarded-for": "198.51.100.42" },
        body: fd,
      });
      const blockedRes = await POST(blockedReq);
      expect(blockedRes.status).toBe(429);
      expect(blockedRes.headers.get("Retry-After")).toBeTruthy();
    } finally {
      if (prevVercel === undefined) delete process.env.VERCEL;
      else process.env.VERCEL = prevVercel;
    }
  });
});
