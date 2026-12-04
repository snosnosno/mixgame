"use client";

import { useEffect } from "react";
import { useHydrateSettings, useI18n } from "@/i18n/useI18n";

/** Loads saved settings and keeps <html lang> in sync with the chosen language. */
export function SettingsHydrator() {
  useHydrateSettings();
  const { lang } = useI18n();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return null;
}
