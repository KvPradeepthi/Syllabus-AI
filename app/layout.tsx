import type { Metadata, Viewport } from "next";
import { Space_Grotesk, Inter, IBM_Plex_Mono } from "next/font/google";
import "./globals.css";

const spaceGrotesk = Space_Grotesk({
  variable: "--font-display",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

const inter = Inter({
  variable: "--font-body",
  subsets: ["latin"],
});

const plexMono = IBM_Plex_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  weight: ["400", "500"],
});

const siteOrigin =
  process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
    ? `https://${(process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL || "").replace(/^https?:\/\//, "")}`
    : "http://localhost:3000";

export const viewport: Viewport = {
  themeColor: "#0e1117",
};

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin),
  title: "SyllabusAI — Interactive Student Learning Nexus",
  description:
    "Turn any syllabus, PDF, or messy lecture notes into a structured study timeline, spaced-repetition flashcards, instant-graded quizzes, topic notes, and study analytics.",
  applicationName: "SyllabusAI",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { url: "/icons/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    title: "SyllabusAI",
    statusBarStyle: "black-translucent",
  },
  keywords: [
    "SyllabusAI",
    "study planner",
    "spaced repetition flashcards",
    "practice quiz",
    "syllabus parser",
    "Google Gemini",
  ],
  openGraph: {
    title: "SyllabusAI — Interactive Student Learning Nexus",
    description:
      "Upload syllabi or lecture notes to generate interactive study timelines, spaced-repetition flashcards, quizzes, and a personal study workspace.",
    type: "website",
    siteName: "SyllabusAI",
  },
  twitter: {
    card: "summary",
    title: "SyllabusAI — Interactive Student Learning Nexus",
    description:
      "Turn syllabi and lecture notes into study timelines, flashcards, quizzes, and study analytics.",
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${spaceGrotesk.variable} ${inter.variable} ${plexMono.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
