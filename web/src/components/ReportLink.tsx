"use client";

import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { fill } from "@/i18n/fill";
import { track } from "@/lib/analytics";
import { BUSINESS } from "@/lib/business";
import { SITE_URL } from "@/lib/seo";
import { getVariant } from "@/poker/variants/registry";
import type { NoteQuestion } from "@/drills/notes/notes";
import { reportMailto } from "@/drills/notes/report";

/** "Ruling looks wrong?": a mail with the question's code. Hidden when no support address is set. */
export function ReportLink({ q, tone = "dark" }: { q: NoteQuestion; tone?: "dark" | "light" }) {
  const { lang, t } = useI18n();
  if (!BUSINESS.email) return null;
  const vars = { game: getVariant(q.variant).name[lang], drill: t(`drill_${q.drill}` as MessageKey) };
  const href = reportMailto(BUSINESS.email, SITE_URL, process.env.APP_VERSION ?? "", q, {
    subject: fill(t("reportSubject"), vars),
    intro: fill(t("reportIntro"), vars),
    codeLabel: t("reportCode"),
    linkLabel: t("reportReplay"),
    versionLabel: t("reportVersion"),
    ask: t("reportAsk"),
  });
  return (
    <a href={href} onClick={() => track("report", q.variant, q.drill)} className={`inline-flex min-h-11 items-center self-center px-2 text-xs font-bold underline underline-offset-4 ${tone === "light" ? "text-felt-950/55 hover:text-felt-950" : "text-white/55 hover:text-white"}`}>
      {t("reportLink")}
    </a>
  );
}
