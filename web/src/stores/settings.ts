"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";

export type Lang = "ko" | "en";
export type GameId = "board" | "hilo" | "pot";

interface SettingsState {
  /** null until detected from the browser on first visit. */
  lang: Lang | null;
  sound: boolean;
  /** High score per game and player count, e.g. highScores.board[3]. */
  highScores: Record<GameId, Record<number, number>>;
  setLang: (lang: Lang) => void;
  setSound: (on: boolean) => void;
  /** Records a finished game; returns true when it is a new high score. */
  submitScore: (game: GameId, players: number, score: number) => boolean;
}

export const useSettings = create<SettingsState>()(
  persist(
    (set, get) => ({
      lang: null,
      sound: true,
      highScores: { board: {}, hilo: {}, pot: {} },
      setLang: (lang) => set({ lang }),
      setSound: (sound) => set({ sound }),
      submitScore: (game, players, score) => {
        const prev = get().highScores[game][players] ?? 0;
        if (score <= prev) return false;
        set((s) => ({ highScores: { ...s.highScores, [game]: { ...s.highScores[game], [players]: score } } }));
        return true;
      },
    }),
    { name: "plo-practice", version: 1, skipHydration: true },
  ),
);
