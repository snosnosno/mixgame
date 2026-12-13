"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { track } from "@/lib/analytics";
import { SITE_URL } from "@/lib/seo";
import { CARD_HEIGHT, CARD_WIDTH, drawShareCard, shareFileName, shareUrl, type ShareCard } from "@/lib/shareCard";
import { gradeFor } from "@/stores/progress";
import { IconShare } from "./Icons";

async function renderCard(card: ShareCard): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas");
  const logo = new Image();
  logo.src = "/logo.svg";
  const ready = await logo.decode().then(() => true, () => false); // the card still works without it
  drawShareCard(ctx, card, ready ? logo : null);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No image"))), "image/png"));
}

function download(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Result picture: the phone's own share sheet (chat apps, stories, save), a download elsewhere. */
export function ShareResult({
  eyebrow,
  title,
  score,
  total,
  facts,
  date,
  path,
  event,
}: Pick<ShareCard, "eyebrow" | "title" | "score" | "total" | "facts" | "date"> & { path: string; event: string[] }) {
  const { t } = useI18n();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<MessageKey | null>(null);

  const share = async () => {
    setBusy(true);
    setNote(null);
    try {
      const grade = gradeFor(score, total);
      const blob = await renderCard({ eyebrow, title, score, total, grade, gradeText: t(`grade_${grade}` as MessageKey), facts, date, site: SITE_URL.replace(/^https?:\/\//, "") });
      const file = new File([blob], shareFileName(date), { type: "image/png" });
      const data = { files: [file], text: `${eyebrow} · ${title} ${score}/${total}\n${shareUrl(SITE_URL, path)}` };
      if (window.matchMedia("(pointer: coarse)").matches && navigator.canShare?.(data)) {
        try {
          await navigator.share(data);
          track("share", ...event);
          return;
        } catch (e) {
          if (e instanceof DOMException && e.name === "AbortError") return; // closed the sheet
        }
      }
      download(file);
      track("share", ...event);
      setNote("shareSaved");
    } catch {
      setNote("shareFailed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="w-full">
      <button type="button" className="btn-ghost w-full" onClick={() => void share()} disabled={busy}>
        <IconShare /> {t("shareResult")}
      </button>
      <p role="status" className={note ? "mt-1.5 text-sm text-white/70" : "sr-only"}>
        {note && t(note)}
      </p>
    </div>
  );
}
