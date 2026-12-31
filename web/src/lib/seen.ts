/** First-time hints already read on this device, one name for each practice. */
export const SEEN_KEY = "mixgame-seen";

export function parseSeen(raw: string | null): string[] {
  try {
    const list: unknown = JSON.parse(raw ?? "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function hasSeen(name: string): boolean {
  try {
    return parseSeen(localStorage.getItem(SEEN_KEY)).includes(name);
  } catch {
    // Nothing can be kept here: a hint before every round would only be in the way.
    return true;
  }
}

export function markSeen(name: string) {
  try {
    const seen = parseSeen(localStorage.getItem(SEEN_KEY));
    if (!seen.includes(name)) localStorage.setItem(SEEN_KEY, JSON.stringify([...seen, name]));
  } catch {
    // Storage is full or blocked: the hint comes again.
  }
}
