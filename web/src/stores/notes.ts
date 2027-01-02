"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { localDateString } from "@/drills/daily/daily";
import { addMiss, sanitizeNotes, solveNote, type NoteEntry, type NoteQuestion } from "@/drills/notes/notes";

export const NOTES_KEY = "mixgame-notes";

interface NotesState {
  notes: NoteEntry[];
  miss: (q: NoteQuestion) => void;
  solve: (q: NoteQuestion) => void;
  clear: () => void;
}

/** The missed-question notebook (drills/notes): on this device only, like the records. */
export const useNotes = create<NotesState>()(
  persist(
    (set) => ({
      notes: [],
      miss: (q) => set((s) => ({ notes: addMiss(s.notes, q, new Date()) })),
      solve: (q) => set((s) => ({ notes: solveNote(s.notes, q, localDateString(new Date())) })),
      clear: () => set({ notes: [] }),
    }),
    {
      name: NOTES_KEY,
      version: 1,
      skipHydration: true,
      merge: (persisted, current) => ({ ...current, notes: sanitizeNotes((persisted as { notes?: unknown } | undefined)?.notes) }),
      partialize: ({ notes }) => ({ notes }),
    },
  ),
);
