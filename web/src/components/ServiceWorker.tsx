"use client";

import { useEffect } from "react";

/** Registers public/sw.js (offline play) in production builds only; dev keeps plain network loads. */
export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Unsupported or blocked (private mode, file://): the app still works online.
    });
  }, []);
  return null;
}
