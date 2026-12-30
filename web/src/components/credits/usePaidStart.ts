"use client";

import { useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { startGate } from "@/credits/startGate";
import { newPlayId, useAccess, useCreditToday, useCredits } from "@/stores/credits";
import { table3DReady } from "../quiz/keeper";
import { useCreditError } from "./Credits";

export type BeginResult = "ok" | "busy" | "locked" | "failed";

/**
 * Starting a paid round, shared by every runner (practice, exam, missed questions): the gate for the
 * start screen, and `begin`, which pays for the round once (a retry after a lost answer reuses the
 * same id, so it costs once) and says what the screen should do next. `free`: a round that never
 * costs a credit (the missed-question notebook, owner decision 2026-12-22).
 */
export function usePaidStart(free = false) {
  const paid = CREDITS_ENABLED && !free;
  const { t } = useI18n();
  // The ledger's day: Korea's in remote mode, like the server's.
  const creditDay = useCreditToday();
  const ready = useCredits((s) => s.ready);
  const access = useAccess(creditDay);
  const play = useCredits((s) => s.play);
  const errorText = useCreditError();
  const playIdRef = useRef<string | null>(null);
  const startingRef = useRef(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");

  /** `table3D`: the round has questions on the 3D table. Without one nothing is paid. */
  const begin = async (table3D = false): Promise<BeginResult> => {
    if (startingRef.current) return "busy";
    if (paid && access === "locked") return "locked";
    setStartError("");
    startingRef.current = true;
    setStarting(true);
    const ready = !table3D || (await table3DReady());
    playIdRef.current ??= newPlayId();
    const r = ready && paid ? await play(playIdRef.current) : null;
    startingRef.current = false;
    setStarting(false);
    if (!ready) {
      setStartError(t("dealNo3d"));
      return "failed";
    }
    if (!r) return "ok";
    if (r.ok) {
      playIdRef.current = null; // the next round is a new one
      return "ok";
    }
    // Out of rounds: the lock screen shows once the ledger says so; the message covers the moment before.
    setStartError(r.error === "offline" ? t("needOnline") : errorText(r.error));
    return "failed";
  };

  return { creditDay, gate: startGate(paid, ready, access), starting, startError, begin };
}
