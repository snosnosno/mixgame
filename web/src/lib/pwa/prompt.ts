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

/** Called from the root layout: keeps the browser's install prompt for the home card. */
export function captureInstallPrompt() {
  const onPrompt = (e: Event) => {
    e.preventDefault(); // our card asks at a better moment
    deferred = e as BeforeInstallPromptEvent;
    emit();
  };
  const onInstalled = () => {
    installed = true;
    deferred = null;
    track("installed");
    emit();
  };
  window.addEventListener("beforeinstallprompt", onPrompt);
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    window.removeEventListener("beforeinstallprompt", onPrompt);
    window.removeEventListener("appinstalled", onInstalled);
  };
}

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
