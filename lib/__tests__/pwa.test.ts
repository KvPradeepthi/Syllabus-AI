import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import manifest from "@/app/manifest";
import {
  PWA_INSTALL_DISMISSED_KEY,
  readInstallDismissed,
  saveInstallDismissed,
  shouldBypassServiceWorkerCache,
} from "@/lib/pwa";

describe("PWA manifest, icons, and service worker rules", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("exports a valid installable Web App Manifest matching SyllabusAI branding", () => {
    const m = manifest();
    expect(m.name).toBe("SyllabusAI");
    expect(m.short_name).toBe("SyllabusAI");
    expect(m.start_url).toBe("/");
    expect(m.scope).toBe("/");
    expect(m.display).toBe("standalone");
    expect(m.background_color).toBe("#0e1117");
    expect(m.theme_color).toBe("#0e1117");

    const icons = m.icons ?? [];
    expect(icons.some((i) => i.sizes === "192x192" && i.type === "image/png")).toBe(true);
    expect(icons.some((i) => i.sizes === "512x512" && i.type === "image/png")).toBe(true);
    expect(icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable")).toBe(true);

    // Verify all referenced icon files exist on disk in public/
    for (const icon of icons) {
      const iconPath = path.join(process.cwd(), "public", icon.src.replace(/^\//, ""));
      expect(fs.existsSync(iconPath)).toBe(true);
    }
  });

  it("never caches API routes, non-GET requests, or cross-origin assets", () => {
    const origin = "https://syllabusai.example.com";
    expect(shouldBypassServiceWorkerCache("/api/generate", "POST", origin)).toBe(true);
    expect(shouldBypassServiceWorkerCache("/api/generate", "GET", origin)).toBe(true);
    expect(shouldBypassServiceWorkerCache("https://evil.example.com/script.js", "GET", origin)).toBe(true);
    expect(shouldBypassServiceWorkerCache("/_next/webpack-hmr", "GET", origin)).toBe(true);

    expect(shouldBypassServiceWorkerCache("/", "GET", origin)).toBe(false);
    expect(shouldBypassServiceWorkerCache("/_next/static/chunks/app.js", "GET", origin)).toBe(false);
    expect(shouldBypassServiceWorkerCache("/icons/icon-192.png", "GET", origin)).toBe(false);
  });

  it("ships public/sw.js and public/offline.html with safe API exclusion and update messaging", () => {
    const swSource = fs.readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");
    const offlineHtml = fs.readFileSync(path.join(process.cwd(), "public", "offline.html"), "utf8");

    expect(swSource).toContain('url.pathname.startsWith("/api/")');
    expect(swSource).toContain('request.method !== "GET"');
    expect(swSource).toContain('event.data.type === "SKIP_WAITING"');
    expect(swSource).toContain("/offline.html");
    expect(offlineHtml).toContain("SyllabusAI");
    expect(offlineHtml).toContain("offline");
  });

  it("persists PWA install prompt dismissal cleanly in localStorage", () => {
    expect(readInstallDismissed()).toBe(false);
    saveInstallDismissed(true);
    expect(window.localStorage.getItem(PWA_INSTALL_DISMISSED_KEY)).toBe("1");
    expect(readInstallDismissed()).toBe(true);
    saveInstallDismissed(false);
    expect(readInstallDismissed()).toBe(false);
  });
});
