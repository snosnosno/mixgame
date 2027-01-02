"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ShortDeckRanking } from "@/poker/eval/high";
import { resolveHouseRules, type HouseRuleChoices, type HouseRules } from "@/poker/rules/houseRules";
import type { AvatarId, CardSkinId, ChipSkinId, ThemeId } from "@/credits/catalog";
import { applyAnswers, applyDaily, applyResult, dailyKey, joinExams, pruneDaily, recordKey, sanitizePersisted, STORAGE_KEY, type DailyRecord, type DrillRecord, type GameAnswer, type Lang, type PersistedV2, type PlayersFor, type TaggedAnswer } from "./records";

export type { Lang } from "./records";
export const STORAGE_VERSION = 2;

interface SettingsState extends PersistedV2 {
  /** House rule options the player changed (absent = APT). */
  houseRules: HouseRuleChoices;
  setLang: (lang: Lang) => void;
  setShortDeck: (ranking: ShortDeckRanking | null) => void;
  setSound: (on: boolean) => void;
  setReal: (on: boolean) => void;
  setUntimed: (on: boolean) => void;
  /** The picked table theme; useActiveTheme says whether it is owned. */
  theme: ThemeId | null;
  setTheme: (theme: ThemeId | null) => void;
  /** The picked card back, chips and avatar; useActiveCard, useActiveChips and useActiveAvatar say whether they may be worn. */
  cardSkin: CardSkinId | null;
  setCardSkin: (id: CardSkinId | null) => void;
  chipSkin: ChipSkinId | null;
  setChipSkin: (id: ChipSkinId | null) => void;
  avatar: AvatarId | null;
  setAvatar: (id: AvatarId | null) => void;
  setGame: (game: string) => void;
  setPlayers: (what: PlayersFor, n: number) => void;
  /** Records a finished drill; returns true when it is a new best for that player count. */
  submitResult: (variant: string, drill: string, play: { players: number; score: number; total: number; tags?: readonly TaggedAnswer[]; streak?: number; questions?: number; unranked?: boolean; focused?: boolean }) => boolean;
  /** Counts a mixed run's answers toward the question types missed most. */
  submitAnswers: (answers: readonly GameAnswer[]) => void;
  /** Records a finished mock exam; taking the same number again changes nothing. */
  submitExam: (exam: { seed: string; right: number; questions: number }) => void;
  /** Records a finished daily mix run; returns true when it is the best of that date and rotation. */
  submitDaily: (run: { date: string; mix: string; score: number; total: number; ms: number }) => boolean;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      lang: null,
      sound: true,
      records: {},
      daily: {},
      exams: [],
      houseRules: {},
      setShortDeck: (shortDeck) => set((s) => ({ houseRules: { ...s.houseRules, shortDeck } })),
      setLang: (lang) => set({ lang }),
      setSound: (sound) => set({ sound }),
      real: false,
      setReal: (real) => set({ real }),
      untimed: false,
      setUntimed: (untimed) => set({ untimed }),
      theme: null,
      setTheme: (theme) => set({ theme }),
      cardSkin: null,
      setCardSkin: (cardSkin) => set({ cardSkin }),
      chipSkin: null,
      setChipSkin: (chipSkin) => set({ chipSkin }),
      avatar: null,
      setAvatar: (avatar) => set({ avatar }),
      game: null,
      setGame: (game) => set({ game }),
      players: {},
      setPlayers: (what, n) => set((s) => ({ players: { ...s.players, [what]: n } })),
      submitResult: (variant, drill, play) => {
        const key = recordKey(variant, drill);
        const { record, isNewBest } = applyResult(get().records[key], { ...play, at: new Date() });
        set((s) => ({ records: { ...s.records, [key]: record } }));
        return isNewBest;
      },
      submitAnswers: (answers) => set((s) => ({ records: applyAnswers(s.records, answers) })),
      submitExam: (exam) => set((s) => ({ exams: joinExams(s.exams ?? [], [{ ...exam, at: new Date().toISOString() }]) })),
      submitDaily: (run) => {
        const key = dailyKey(run.date, run.mix);
        const prev = get().daily[key];
        const { record, isNewBest } = applyDaily(prev, { ...run, at: new Date() });
        set((s) => ({ daily: pruneDaily({ ...s.daily, [key]: record }) }));
        // The first run of the day is the record by default: only a better second run is news.
        return isNewBest && !!prev;
      },
    }),
    {
      name: STORAGE_KEY,
      version: STORAGE_VERSION,
      skipHydration: true,
      // Saved data is untrusted input (hand edits, old bugs): keep only well-formed fields.
      merge: (persisted, current) => ({ ...current, ...sanitizePersisted(persisted) }),
      partialize: ({ lang, sound, real, untimed, theme, cardSkin, chipSkin, avatar, game, players, records, daily, exams, houseRules }) => ({ lang, sound, real, untimed, theme, cardSkin, chipSkin, avatar, game, players, records, daily, exams, houseRules }),
    },
  ),
);

/** The saved record for a drill, or undefined if never played. */
export const useRecord = (variant: string, drill: string): DrillRecord | undefined => useSettings((s) => s.records[recordKey(variant, drill)]);

/** The best daily mix run of a date and rotation, or undefined if not played. */
export const useDailyRecord = (date: string | null, mix: string): DailyRecord | undefined =>
  useSettings((s) => (date ? s.daily[dailyKey(date, mix)] : undefined));

/** The house rules in effect (APT plus the player's options). */
export const useHouseRules = (): HouseRules => resolveHouseRules(useSettings((s) => s.houseRules));
