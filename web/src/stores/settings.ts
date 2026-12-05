"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { applyResult, recordKey, STORAGE_KEY, type DrillRecord, type Lang, type PersistedV2 } from "./records";

export type { Lang } from "./records";
export const STORAGE_VERSION = 2;

interface SettingsState extends PersistedV2 {
  setLang: (lang: Lang) => void;
  setSound: (on: boolean) => void;
  /** Records a finished drill; returns true when it is a new best for that player count. */
  submitResult: (variant: string, drill: string, play: { players: number; score: number; total: number }) => boolean;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      lang: null,
      sound: true,
      records: {},
      setLang: (lang) => set({ lang }),
      setSound: (sound) => set({ sound }),
      submitResult: (variant, drill, play) => {
        const key = recordKey(variant, drill);
        const { record, isNewBest } = applyResult(get().records[key], { ...play, at: new Date() });
        set((s) => ({ records: { ...s.records, [key]: record } }));
        return isNewBest;
      },
    }),
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      skipHydration: true,
      partialize: ({ lang, sound, records }) => ({ lang, sound, records }),
    },
  ),
);

/** The saved record for a drill, or undefined if never played. */
export const useRecord = (variant: string, drill: string): DrillRecord | undefined => useSettings((s) => s.records[recordKey(variant, drill)]);
