"use client";

import { useSyncExternalStore } from "react";
import { track } from "@/lib/analytics";

/** Chromium's install event (not in the DOM typings yet). */
export interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let deferred: BeforeInstallPromptEvent | null = null;
let installed = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/**
 * Listens as soon as this module loads (before React hydrates): browsers may fire the install event
 * early, and an event fired before anyone listens is lost.
 */
function capture() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault(); // our card asks at a better moment
    deferred = e as BeforeInstallPromptEvent;
    emit();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    deferred = null;
    track("installed");
    emit();
  });
}
if (typeof window !== "undefined") capture();

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useInstallPrompt = () => useSyncExternalStore(subscribe, () => deferred, () => null);
export const useJustInstalled = () => useSyncExternalStore(subscribe, () => installed, () => false);

/** Shows the browser's own install dialog; true when the player accepted. */
export async function promptInstall(): Promise<boolean> {
  const e = deferred;
  if (!e) return false;
  deferred = null;
  emit();
  await e.prompt();
  return (await e.userChoice).outcome === "accepted";
}

export const isStandalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
