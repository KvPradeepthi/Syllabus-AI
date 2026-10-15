import { NextRequest, NextResponse } from "next/server";
import { GoogleGenAI, Type } from "@google/genai";

export const runtime = "nodejs";
export const maxDuration = 60;

const RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    subject: {
      type: Type.STRING,
      description: "Short name of the subject/course this material covers",
    },
    timeline: {
      type: Type.ARRAY,
      description: "Chronological / logical study timeline, ordered from first topic to last",
      items: {
        type: Type.OBJECT,
        properties: {
          order: { type: Type.INTEGER },
          topic: { type: Type.STRING },
          summary: { type: Type.STRING, description: "1-2 sentence summary of what to study" },
          estimatedMinutes: { type: Type.INTEGER },
        },
        required: ["order", "topic", "summary", "estimatedMinutes"],
      },
    },
    flashcards: {
      type: Type.ARRAY,
      description: "8-12 flashcards covering key concepts",
      items: {
        type: Type.OBJECT,
        properties: {
          front: { type: Type.STRING, description: "Question or term" },
          back: { type: Type.STRING, description: "Answer or definition" },
        },
        required: ["front", "back"],
      },
    },
    quiz: {
      type: Type.ARRAY,
      description: "Exactly 5 multiple choice questions",
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          options: {
            type: Type.ARRAY,
            items: { type: Type.STRING },
            description: "Exactly 4 options",
          },
          correctIndex: {
            type: Type.INTEGER,
            description: "Index (0-3) of the correct option",
          },
          explanation: { type: Type.STRING, description: "Brief explanation of the correct answer" },
        },
        required: ["question", "options", "correctIndex", "explanation"],
      },
    },
  },
  required: ["subject", "timeline", "flashcards", "quiz"],
};

const SYSTEM_PROMPT = `You are SyllabusAI, an expert study coach. You will receive a messy syllabus, lecture notes, or study material (as a document or as raw text). Your job:

1. Read and understand the material, even if it's disorganized, has inconsistent formatting, or mixes multiple topics.
2. Produce a chronological/logical STUDY TIMELINE breaking the material into an ordered sequence of topics to study, each with a realistic estimated study time in minutes.
3. Produce 8-12 FLASHCARDS covering the most important concepts, terms, and definitions from the material.
4. Produce a 5-QUESTION MULTIPLE CHOICE QUIZ (4 options each) that tests understanding of the material, with the correct answer index and a short explanation for each.

Base everything strictly on the content provided — do not invent topics that aren't in the source material. If the material is very short, keep the timeline and flashcards proportionally shorter but always return at least 3 timeline items, 5 flashcards, and 5 quiz questions.`;

export async function POST(req: NextRequest) {
  try {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      return NextResponse.json(
        { error: "Server is missing GEMINI_API_KEY. Add it to .env.local and restart the dev server." },
        { status: 500 }
      );
    }

    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const pastedText = formData.get("text") as string | null;

    if (!file && !pastedText) {
      return NextResponse.json({ error: "No file or text provided." }, { status: 400 });
    }

    if (file && file.size > 15 * 1024 * 1024) {
      return NextResponse.json(
        { error: "Uploaded file is too large. Please upload a file smaller than 15MB." },
        { status: 400 }
      );
    }

    const ai = new GoogleGenAI({ apiKey });
    const contentParts: any[] = [{ text: SYSTEM_PROMPT }];

    if (file) {
      const isText = file.name?.endsWith(".txt") || file.name?.endsWith(".md") || file.type?.startsWith("text/");
      if (isText) {
        const textContents = await file.text();
        contentParts.push({ text: `Here is the study material (from uploaded file):\n\n${textContents}` });
      } else {
        const bytes = Buffer.from(await file.arrayBuffer());
        const base64 = bytes.toString("base64");
        const mimeType = file.type || "application/pdf";
        contentParts.push({
          inlineData: {
            mimeType,
            data: base64,
          },
        });
      }
    } else if (pastedText) {
      contentParts.push({ text: `Here is the study material:\n\n${pastedText}` });
    }

    const modelsToTry = ["gemini-3.8-flash", "gemini-3.1-flash-lite", "gemini-3-flash-preview"];
    let text = "";
    let lastError: any = null;

    for (const modelName of modelsToTry) {
      try {
        const response = await ai.models.generateContent({
          model: modelName,
          contents: [{ role: "user", parts: contentParts }],
          config: {
            responseMimeType: "application/json",
            responseSchema: RESPONSE_SCHEMA,
          },
        });
        if (response.text) {
          text = response.text;
          break;
        }
      } catch (err: any) {
        lastError = err;
        console.warn(`Model ${modelName} failed, trying fallback:`, err?.message || err);
      }
    }

    if (!text) {
      if (lastError) throw lastError;
      return NextResponse.json({ error: "Gemini returned an empty response." }, { status: 502 });
    }

    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      return NextResponse.json(
        { error: "Failed to parse Gemini's response as JSON.", raw: text },
        { status: 502 }
      );
    }

    return NextResponse.json(parsed);
  } catch (err: any) {
    console.error("Generate error:", err);

    let rawMsg = String(err?.message || "");
    try {
      const parsedMsg = JSON.parse(rawMsg);
      if (parsedMsg?.error?.message) {
        rawMsg = parsedMsg.error.message;
      }
    } catch {}

    const errMessage = rawMsg.toLowerCase();
    const status = err?.status || err?.statusCode || err?.status_code;

    if (
      status === 429 ||
      errMessage.includes("429") ||
      errMessage.includes("resourceexhausted") ||
      errMessage.includes("quota exceeded") ||
      errMessage.includes("rate limit")
    ) {
      return NextResponse.json(
        { error: "Gemini API rate limit hit. Please wait a few seconds and try again." },
        { status: 429 }
      );
    }

    if (
      status === 503 ||
      errMessage.includes("503") ||
      errMessage.includes("high demand") ||
      errMessage.includes("unavailable")
    ) {
      return NextResponse.json(
        { error: "Gemini models are currently experiencing high demand. Please try again in a moment." },
        { status: 503 }
      );
    }

    if (
      status === 504 ||
      status === 408 ||
      errMessage.includes("timeout") ||
      errMessage.includes("deadline exceeded") ||
      errMessage.includes("etimedout") ||
      errMessage.includes("aborterror")
    ) {
      return NextResponse.json(
        { error: "The request to Gemini timed out. Please try uploading a smaller file or pasting less text." },
        { status: 504 }
      );
    }

    return NextResponse.json(
      { error: rawMsg || "Something went wrong while generating your study suite." },
      { status: 500 }
    );
  }
}
