"use client";

import { useEffect } from "react";
import { useHydrateSettings, useI18n } from "@/i18n/useI18n";
import { paintCards, paintChips, paintTheme, useActiveCard, useActiveChips, useActiveTheme } from "@/stores/credits";

/** Loads saved settings and keeps <html lang> and the table theme in sync with them. */
export function SettingsHydrator() {
  useHydrateSettings();
  const { lang } = useI18n();
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const theme = useActiveTheme();
  useEffect(() => paintTheme(theme), [theme]);
  const cards = useActiveCard();
  useEffect(() => paintCards(cards), [cards]);
  const chips = useActiveChips();
  useEffect(() => paintChips(chips), [chips]);
  return null;
}
