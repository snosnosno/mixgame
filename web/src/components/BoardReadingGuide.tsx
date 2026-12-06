"use client";

import { boardReadingGuide } from "@/i18n/messages";
import { useI18n } from "@/i18n/useI18n";
import { Modal } from "./Shell";

/** Ways to pick two hole cards: C(n, 2). Times C(5, 3) = 10 board triples gives the hands to check. */
const holePairs = (n: number) => (n * (n - 1)) / 2;

export function BoardReadingGuide({ holeCards, open, onClose }: { holeCards: number; open: boolean; onClose: () => void }) {
  const { lang, t } = useI18n();
  const pairs = holePairs(holeCards);
  const vars: Record<string, number> = { n: holeCards, pairs, combos: pairs * 10 };
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k]));
  return (
    <Modal open={open} onClose={onClose} title={t("boardReadingGuide")}>
      <div className="space-y-4">
        {boardReadingGuide[lang].map((s) => (
          <section key={s.title}>
            <h3 className="mb-1.5 font-bold text-felt-800">{s.title}</h3>
            <ul className="list-disc space-y-1 rounded-xl bg-felt-950/[0.05] py-3 pl-8 pr-3 marker:text-gold-500 text-[15px] leading-relaxed">
              {s.points.map((p) => (
                <li key={p}>{fill(p)}</li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Modal>
  );
}
