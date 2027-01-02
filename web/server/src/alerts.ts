import type { Alert, Store } from "./store";

/**
 * What goes wrong without anyone looking at the screen. "payment": money may have moved without its
 * credits. "portone", "play": PortOne or Google Play gave no usable answer. "server": a request failed on our side. "backup"
 * and "supabase": a scheduled job failed (its next success clears it).
 */
export type AlertKind = "payment" | "portone" | "play" | "server" | "backup" | "supabase";

/** One lost answer is normal; this many within a day of each other are not. */
const ENOUGH: Partial<Record<AlertKind, number>> = { portone: 3, play: 3, server: 3, supabase: 2 };

/** Writes a problem down. Never throws: the request it happened in has to go on. */
export async function raise(store: Store, kind: AlertKind, detail: string, at: string): Promise<void> {
  console.error("alert", kind, detail);
  await store.addAlert(kind, detail.slice(0, 200), at).catch((e) => console.error("alert not saved", e));
}

/** The kinds worth telling the operator about. */
export const problems = (alerts: readonly Alert[]): string[] => alerts.filter((a) => a.count >= (ENOUGH[a.kind as AlertKind] ?? 1)).map((a) => a.kind);
