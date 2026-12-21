"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { fill } from "@/i18n/fill";
import { track } from "@/lib/analytics";
import { SITE_URL } from "@/lib/seo";
import { CERT_HEIGHT, CERT_WIDTH, certificateFileName, drawCertificate, type Certificate } from "@/lib/certificate";
import { getVariant } from "@/poker/variants/registry";
import { certificateName, examResult, NAME_MAX, PASS_PERCENT, type ExamPlan, type ExamResult } from "@/drills/exam/exam";
import { subtotals, weakestSegment } from "@/drills/daily/daily";
import { IconHistory, IconPlay, IconShare } from "../Icons";
import { AdBanner } from "../credits/Credits";
import { marks, type Played } from "../daily/segments";

/** The exam's result: pass or not, the weakest game, and on a pass the certificate form. */
export function ExamOver({ plan, log, date, onReview, onRetake, onNew }: { plan: ExamPlan; log: Played[]; date: string; onReview: () => void; onRetake: () => void; onNew: () => void }) {
  const { lang, t } = useI18n();
  const m = marks(plan, log);
  const r = examResult(m);
  const weakest = weakestSegment(subtotals({ date, mix: "dealersChoice", segments: plan.segments }, m));
  return (
    <div className="panel mx-auto mt-2 flex w-full max-w-md animate-pop flex-col items-center gap-4 px-5 pb-5 pt-6 text-center">
      <p className="eyebrow">
        {t("examTitle")} · {t("examNumber")} {plan.seed}
      </p>
      <p className={`rounded-full px-5 py-1 text-lg font-black ${r.passed ? "bg-gradient-to-b from-gold-300 to-gold-500 text-felt-950" : "border border-white/20 text-white/85"}`}>{t(r.passed ? "examPassed" : "examFailed")}</p>
      <div>
        <div className="tabular text-6xl font-black leading-none tracking-tight text-gold-300 drop-shadow">{r.percent}%</div>
        <div className="mt-1 text-sm text-white/70">
          {fill(t("examRight"), { n: r.questions, right: r.right })} · {fill(t("examPassLine"), { pass: PASS_PERCENT })}
        </div>
      </div>
      {r.passed ? <CertificateForm plan={plan} result={r} date={date} /> : weakest !== null && <p className="text-sm font-semibold text-lose">{fill(t("examFailHint"), { game: getVariant(plan.segments[weakest].variant).name[lang] })}</p>}
      <div className="flex w-full gap-2">
        <button type="button" className="btn-ghost flex-1" onClick={onReview}>
          <IconHistory /> {t("review")}
        </button>
        <button type="button" className="btn-primary flex-1" onClick={onNew}>
          <IconPlay className="h-4 w-4" /> {t("examRetry")}
        </button>
      </div>
      {!r.passed && (
        <button type="button" className="text-sm font-bold text-white/60 underline underline-offset-4 hover:text-white" onClick={onRetake}>
          {t("examReplay")}
        </button>
      )}
      <AdBanner />
    </div>
  );
}

async function renderCertificate(cert: Certificate): Promise<Blob> {
  const canvas = document.createElement("canvas");
  canvas.width = CERT_WIDTH;
  canvas.height = CERT_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("No 2D canvas");
  const logo = new Image();
  logo.src = "/logo.svg";
  const ready = await logo.decode().then(
    () => true,
    () => false,
  );
  drawCertificate(ctx, cert, ready ? logo : null);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("No image"))), "image/png"));
}

/** The name is typed here, drawn into the picture on this device, and kept nowhere. */
function CertificateForm({ plan, result, date }: { plan: ExamPlan; result: ExamResult; date: string }) {
  const { t } = useI18n();
  const [raw, setRaw] = useState("");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<MessageKey | null>(null);
  const name = certificateName(raw);

  const save = async () => {
    if (!name) return;
    setBusy(true);
    setNote(null);
    try {
      const blob = await renderCertificate({
        heading: t("examCertHeading"),
        title: `${t("appTitle")} · ${t("examTitle")}`,
        name,
        body: fill(t("examCertBody"), { n: result.questions, right: result.right, percent: result.percent }),
        facts: [
          { label: t("score"), value: `${result.right} / ${result.questions}` },
          { label: t("examDate"), value: date },
          { label: t("examNumber"), value: plan.seed },
        ],
        note: t("examCertNote"),
        site: SITE_URL.replace(/^https?:\/\//, ""),
      });
      const file = new File([blob], certificateFileName(plan.seed, date), { type: "image/png" });
      const url = URL.createObjectURL(file);
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
      track("certificate");
      setNote("examCertSaved");
    } catch {
      setNote("shareFailed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form
      className="flex w-full flex-col gap-2 rounded-2xl border border-gold-400/35 bg-gold-400/10 p-3 text-left"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <label htmlFor="cert-name" className="text-sm font-extrabold text-gold-100">
        {t("examCertName")}
      </label>
      <input id="cert-name" value={raw} maxLength={NAME_MAX * 2} autoComplete="name" onChange={(e) => setRaw(e.target.value)} className="h-11 rounded-xl border border-white/15 bg-felt-950/60 px-3 text-base text-white outline-none focus:border-gold-400" />
      <p className="text-xs leading-snug text-white/65">{t("examCertNameHint")}</p>
      <button type="submit" className="btn-primary" disabled={!name || busy}>
        <IconShare /> {t("examCertSave")}
      </button>
      <p role="status" className={note ? "text-sm text-white/75" : "sr-only"}>
        {note && t(note)}
      </p>
    </form>
  );
}
