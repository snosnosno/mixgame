"use client";

import { useEffect } from "react";
import { captureInstallPrompt } from "@/lib/pwa/prompt";

/** Keeps the install prompt for the home card, and registers public/sw.js (offline play) in production builds only; dev keeps plain network loads. */
export function ServiceWorker() {
  useEffect(() => captureInstallPrompt(), []);
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Unsupported or blocked (private mode, file://): the app still works online.
    });
  }, []);
  return null;
}
