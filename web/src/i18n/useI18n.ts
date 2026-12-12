"use client";

import { useCredits } from "@/stores/credits";
import { useEffect } from "react";
import { STORAGE_VERSION, useSettings, type Lang } from "@/stores/settings";
import { migrateStorage } from "@/stores/records";
import { en, ko, type MessageKey } from "./messages";
import type { HighHand } from "@/poker/eval/high";
import { describeHigh as describeHighHand } from "@/poker/eval/describe";

const dictionaries = { ko, en };

/**
 * Loads saved settings after the first render (so server HTML and the first
 * client render match), then picks the browser language on a first visit.
 */
export function useHydrateSettings() {
  useEffect(() => {
    try {
      migrateStorage(localStorage, STORAGE_VERSION);
    } catch {
      // Storage blocked (private mode): start fresh.
    }
    void Promise.resolve(useSettings.persist.rehydrate()).then(() => {
      const { lang, setLang, records } = useSettings.getState();
      if (lang === null) setLang(navigator.language.toLowerCase().startsWith("ko") ? "ko" : "en");
      // Credits load after the records: players who already practised get the thank-you bonus.
      return Promise.resolve(useCredits.persist.rehydrate()).then(() => useCredits.getState().init(Object.keys(records).length > 0));
    });
  }, []);
}

export function useI18n() {
  const stored = useSettings((s) => s.lang);
  const lang: Lang = stored ?? "ko";
  const dict = dictionaries[lang];
  const t = (key: MessageKey) => dict[key];

  /** "풀하우스 · K♠ K♥ K♦ 7♣ 7♦" */
  const describeHigh = (hand: HighHand) => describeHighHand(hand, lang);

  return { lang, t, describeHigh };
}
