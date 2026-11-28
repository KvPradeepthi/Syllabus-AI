"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  canRegisterServiceWorker,
  isStandaloneDisplayMode,
  readInstallDismissed,
  saveInstallDismissed,
  type BeforeInstallPromptEvent,
} from "@/lib/pwa";

export type PwaStatus = {
  isOnline: boolean;
  isStandalone: boolean;
  canInstall: boolean;
  updateAvailable: boolean;
  swRegistered: boolean;
  promptInstall: () => Promise<void>;
  dismissInstallPrompt: () => void;
  applyUpdate: () => void;
  dismissUpdate: () => void;
};

function subscribeOnlineStatus(callback: () => void): () => void {
  window.addEventListener("online", callback);
  window.addEventListener("offline", callback);
  return () => {
    window.removeEventListener("online", callback);
    window.removeEventListener("offline", callback);
  };
}

function subscribeDisplayMode(callback: () => void): () => void {
  window.addEventListener("appinstalled", callback);
  const mql =
    typeof window.matchMedia === "function"
      ? window.matchMedia("(display-mode: standalone)")
      : null;
  mql?.addEventListener?.("change", callback);
  return () => {
    window.removeEventListener("appinstalled", callback);
    mql?.removeEventListener?.("change", callback);
  };
}

const installDismissListeners = new Set<() => void>();

function subscribeInstallDismissed(callback: () => void): () => void {
  installDismissListeners.add(callback);
  window.addEventListener("storage", callback);
  return () => {
    installDismissListeners.delete(callback);
    window.removeEventListener("storage", callback);
  };
}

function notifyInstallDismissed() {
  for (const listener of installDismissListeners) {
    listener();
  }
}

export function usePwaStatus(): PwaStatus {
  const isOnline = useSyncExternalStore(
    subscribeOnlineStatus,
    () => (typeof navigator !== "undefined" ? navigator.onLine : true),
    () => true
  );
  const isStandalone = useSyncExternalStore(
    subscribeDisplayMode,
    isStandaloneDisplayMode,
    () => false
  );
  const installDismissed = useSyncExternalStore(
    subscribeInstallDismissed,
    readInstallDismissed,
    () => false
  );

  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [swRegistered, setSwRegistered] = useState(false);

  const registrationRef = useRef<ServiceWorkerRegistration | null>(null);
  const userRequestedUpdateRef = useRef(false);

  useEffect(() => {
    function handleBeforeInstallPrompt(e: Event) {
      e.preventDefault();
      if (!isStandaloneDisplayMode()) {
        setInstallEvent(e as BeforeInstallPromptEvent);
      }
    }

    function handleAppInstalled() {
      setInstallEvent(null);
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
      window.removeEventListener("appinstalled", handleAppInstalled);
    };
  }, []);

  useEffect(() => {
    if (!canRegisterServiceWorker()) return;

    let unmounted = false;
    let reloading = false;

    function handleControllerChange() {
      if (!userRequestedUpdateRef.current || reloading) return;
      reloading = true;
      window.location.reload();
    }

    navigator.serviceWorker.addEventListener("controllerchange", handleControllerChange);

    navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .then((registration) => {
        if (unmounted) return;
        registrationRef.current = registration;
        setSwRegistered(true);

        if (registration.waiting) {
          setUpdateAvailable(true);
        }

        registration.addEventListener("updatefound", () => {
          const installing = registration.installing;
          if (!installing) return;
          installing.addEventListener("statechange", () => {
            if (
              installing.state === "installed" &&
              navigator.serviceWorker.controller
            ) {
              setUpdateAvailable(true);
            }
          });
        });
      })
      .catch(() => {
        if (!unmounted) {
          setSwRegistered(false);
        }
      });

    return () => {
      unmounted = true;
      navigator.serviceWorker.removeEventListener("controllerchange", handleControllerChange);
    };
  }, []);

  const promptInstall = useCallback(async () => {
    if (!installEvent) return;
    try {
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      if (choice.outcome === "dismissed") {
        saveInstallDismissed(true);
        notifyInstallDismissed();
      }
      setInstallEvent(null);
    } catch {
      setInstallEvent(null);
    }
  }, [installEvent]);

  const dismissInstallPrompt = useCallback(() => {
    saveInstallDismissed(true);
    notifyInstallDismissed();
  }, []);

  const applyUpdate = useCallback(() => {
    const waitingWorker = registrationRef.current?.waiting;
    if (waitingWorker) {
      userRequestedUpdateRef.current = true;
      waitingWorker.postMessage({ type: "SKIP_WAITING" });
    } else {
      window.location.reload();
    }
  }, []);

  const dismissUpdate = useCallback(() => {
    setUpdateAvailable(false);
  }, []);

  return {
    isOnline,
    isStandalone,
    canInstall: Boolean(installEvent) && !installDismissed && !isStandalone,
    updateAvailable,
    swRegistered,
    promptInstall,
    dismissInstallPrompt,
    applyUpdate,
    dismissUpdate,
  };
}
