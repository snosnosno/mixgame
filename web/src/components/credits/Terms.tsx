"use client";

import { useI18n } from "@/i18n/useI18n";
import { termsSections } from "@/i18n/messages";
import { PageShell } from "../Shell";

/** Business details shown with the terms (상호·대표자·사업자등록번호·통신판매업 신고번호·주소), "|" between lines. */
const BUSINESS = (process.env.NEXT_PUBLIC_BUSINESS_INFO ?? "").split("|").map((s) => s.trim()).filter(Boolean);
const CONTACT = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? "";
export const TERMS_DATE = "2026-12-12";

export function Terms() {
  const { lang, t } = useI18n();
  return (
    <PageShell title={t("termsTitle")} backHref="/store/">
      <article className="flex flex-col gap-4">
        <p className="tabular px-1 text-xs text-white/55">{t("termsUpdated").replace("{date}", TERMS_DATE)}</p>
        {termsSections[lang].map((s) => (
          <section key={s.title} className="panel p-4">
            <h2 className="mb-2 text-lg font-extrabold">{s.title}</h2>
            <ul className="space-y-1.5 text-sm leading-relaxed text-white/85">
              {s.points.map((p) => (
                <li key={p} className="flex gap-2">
                  <span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-400" />
                  {p}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section className="panel p-4 text-sm">
          <h2 className="mb-2 text-lg font-extrabold">{t("termsBusiness")}</h2>
          {BUSINESS.length > 0 ? (
            <ul className="space-y-0.5 text-white/80">
              {BUSINESS.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          ) : (
            <p className="text-white/60">{t("termsBusinessPending")}</p>
          )}
          {CONTACT && (
            <p className="mt-2">
              {t("termsContact")}:{" "}
              <a className="font-bold text-gold-300 underline" href={`mailto:${CONTACT}`}>
                {CONTACT}
              </a>
            </p>
          )}
        </section>
      </article>
    </PageShell>
  );
}
