"use client";

import { useI18n } from "@/i18n/useI18n";
import { privacySections, termsSections } from "@/i18n/messages";
import { CREDITS_ENABLED } from "@/credits/enabled";
import Link from "next/link";
import { PageShell } from "../Shell";
import { BusinessPanel } from "../BusinessInfo";

/** The credit terms changed with per-round credits (ADR-0007); the free terms did not. */
export const TERMS_DATE = CREDITS_ENABLED ? "2026-12-16" : "2026-12-13";
export const PRIVACY_DATE = "2026-12-13";

export function Terms() {
  return <PolicyPage kind="terms" />;
}

export function Privacy() {
  return <PolicyPage kind="privacy" />;
}

/** Terms or privacy policy: numbered sections, then the seller details. */
function PolicyPage({ kind }: { kind: "terms" | "privacy" }) {
  const { lang, t } = useI18n();
  const sections = (kind === "terms" ? termsSections : privacySections)[lang];
  return (
    <PageShell
      title={t(kind === "privacy" ? "privacyTitle" : CREDITS_ENABLED ? "termsTitle" : "footerTerms")}
      backHref={kind === "terms" && CREDITS_ENABLED ? "/store/" : "/"}
    >
      <article className="flex flex-col gap-4 break-keep">
        <p className="tabular px-1 text-xs text-white/55">
          {t("termsUpdated").replace(
            "{date}",
            kind === "terms" ? TERMS_DATE : PRIVACY_DATE,
          )}
        </p>
        {sections.map((s) => (
          <section key={s.title} className="panel p-4">
            <h2 className="mb-2 text-lg font-extrabold">{s.title}</h2>
            <ul className="space-y-1.5 text-sm leading-relaxed text-white/85">
              {s.points.map((p) => (
                <li key={p} className="flex gap-2">
                  <span
                    aria-hidden
                    className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-gold-400"
                  />
                  {p}
                </li>
              ))}
            </ul>
          </section>
        ))}
        <BusinessPanel />
        {kind === "terms" && (
          <Link
            href="/privacy/"
            className="px-1 text-sm font-bold text-gold-300 underline-offset-4 hover:underline"
          >
            {t("privacyTitle")} →
          </Link>
        )}
      </article>
    </PageShell>
  );
}
