"use client";

import { useRef, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { startGate, startStep } from "@/credits/startGate";
import { adDue } from "@/ads/gate";
import { newPlayId, useAccess, useSkipsForcedAds, useCreditToday, useCredits } from "@/stores/credits";
import { useCreditError } from "./Credits";

export type BeginResult = "ok" | "busy" | "locked" | "ad" | "failed";

/**
 * Starting a paid round, shared by every runner (practice, exam, missed questions): the gate for the
 * start screen, and `begin`, which pays for the round once (a retry after a lost answer reuses the
 * same id, so it costs once) and says what the screen should do next. `free`: a round that never
 * costs a credit (the missed-question notebook, owner decision 2026-12-22); the ad step still applies.
 */
export function usePaidStart(free = false) {
  const paid = CREDITS_ENABLED && !free;
  const { t } = useI18n();
  // The ledger's day: Korea's in remote mode, like the server's.
  const creditDay = useCreditToday();
  const ready = useCredits((s) => s.ready);
  const access = useAccess(creditDay);
  const adFree = useSkipsForcedAds();
  const play = useCredits((s) => s.play);
  const errorText = useCreditError();
  const playIdRef = useRef<string | null>(null);
  const startingRef = useRef(false);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");

  const begin = async (): Promise<BeginResult> => {
    if (startingRef.current) return "busy";
    const step = startStep(paid, access, adDue(adFree));
    if (step !== "pay") return step;
    setStartError("");
    if (!paid) return "ok";
    playIdRef.current ??= newPlayId();
    startingRef.current = true;
    setStarting(true);
    const r = await play(playIdRef.current);
    startingRef.current = false;
    setStarting(false);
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
