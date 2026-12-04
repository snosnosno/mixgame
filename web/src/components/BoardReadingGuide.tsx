"use client";

import { boardReadingGuide } from "@/i18n/messages";
import { useI18n } from "@/i18n/useI18n";
import { Modal } from "./Shell";

export function BoardReadingGuide({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { lang, t } = useI18n();
  const guide = boardReadingGuide[lang];
  return (
    <Modal open={open} onClose={onClose} title={t("boardReadingGuide")}>
      <div className="space-y-4">
        {guide.sections.map((s) => (
          <section key={s.title}>
            <h3 className="mb-1.5 font-bold text-felt-800">{s.title}</h3>
            <ul className="list-disc space-y-1 rounded-xl bg-felt-950/[0.05] py-3 pl-8 pr-3 marker:text-gold-500 text-[15px] leading-relaxed">
              {s.points.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          </section>
        ))}
        <p className="rounded-xl border border-gold-500/50 bg-gold-200/30 p-3 text-sm">{guide.footer}</p>
      </div>
    </Modal>
  );
}
