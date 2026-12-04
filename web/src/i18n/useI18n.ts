"use client";

import { useEffect } from "react";
import { useSettings, type Lang } from "@/stores/settings";
import { en, handNames, ko, type MessageKey } from "./messages";
import { HandCategory, straightHighLabel, type HighHand } from "@/lib/game/handRank";
import { describeCards } from "@/lib/game/cards";

const dictionaries = { ko, en };

/**
 * Loads saved settings after the first render (so server HTML and the first
 * client render match), then picks the browser language on a first visit.
 */
export function useHydrateSettings() {
  useEffect(() => {
    void Promise.resolve(useSettings.persist.rehydrate()).then(() => {
      const { lang, setLang } = useSettings.getState();
      if (lang === null) setLang(navigator.language.toLowerCase().startsWith("ko") ? "ko" : "en");
    });
  }, []);
}

export function useI18n() {
  const stored = useSettings((s) => s.lang);
  const lang: Lang = stored ?? "ko";
  const dict = dictionaries[lang];
  const t = (key: MessageKey) => dict[key];

  /** "풀하우스 · K♠ K♥ K♦ 7♣ 7♦" */
  const describeHigh = (hand: HighHand) => {
    let name: string = handNames[lang][hand.category];
    if (hand.category === HandCategory.Straight || hand.category === HandCategory.StraightFlush) {
      name = lang === "ko" ? `${straightHighLabel(hand)} 하이 ${name}` : `${straightHighLabel(hand)}-high ${name}`;
    }
    return `${name} · ${describeCards(hand.cards)}`;
  };

  return { lang, t, describeHigh };
}
