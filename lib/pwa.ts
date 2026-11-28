export const PWA_INSTALL_DISMISSED_KEY = "syllabusai.pwa.installDismissed";

export type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
};

/**
 * Pure helper mirroring the Service Worker bypass policy so cache-exclusion
 * rules can be verified independently in unit tests.
 */
export function shouldBypassServiceWorkerCache(
  urlString: string,
  method: string = "GET",
  appOrigin: string = "https://syllabusai.local"
): boolean {
  if (method.toUpperCase() !== "GET") return true;

  let parsed: URL;
  try {
    parsed = new URL(urlString, appOrigin);
  } catch {
    return true;
  }

  if (parsed.origin !== appOrigin) return true;
  if (parsed.pathname.startsWith("/api/")) return true;
  if (parsed.pathname.startsWith("/_next/webpack-hmr")) return true;
  return false;
}

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === "undefined") return false;
  const mediaMatch =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(display-mode: standalone)").matches;
  const navigatorStandalone =
    typeof navigator !== "undefined" &&
    Boolean((navigator as Navigator & { standalone?: boolean }).standalone);
  return mediaMatch || navigatorStandalone;
}

export function readInstallDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(PWA_INSTALL_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function saveInstallDismissed(dismissed: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (dismissed) {
      window.localStorage.setItem(PWA_INSTALL_DISMISSED_KEY, "1");
    } else {
      window.localStorage.removeItem(PWA_INSTALL_DISMISSED_KEY);
    }
  } catch {
    // Ignore storage quota/restriction errors
  }
}

export function canRegisterServiceWorker(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") return false;
  if (!("serviceWorker" in navigator)) return false;
  const isLocalhost =
    window.location.hostname === "localhost" ||
    window.location.hostname === "127.0.0.1" ||
    window.location.hostname === "[::1]";
  return window.isSecureContext || window.location.protocol === "https:" || isLocalhost;
}
