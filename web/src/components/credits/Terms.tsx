"use client";

import { useI18n } from "@/i18n/useI18n";
import { privacySections, refundSections, termsSections } from "@/i18n/legal";
import { CREDITS_ENABLED } from "@/credits/enabled";
import Link from "next/link";
import { PageShell } from "../Shell";
import { BusinessPanel } from "../BusinessInfo";

/** The credit terms changed with the price of a round without the clock; the free terms did not. */
const CREDIT_TERMS_DATE = "2027-01-01";
export const TERMS_DATE = CREDITS_ENABLED ? CREDIT_TERMS_DATE : "2026-12-13";
export const PRIVACY_DATE = "2027-01-09";

export function Terms() {
  return <PolicyPage kind="terms" />;
}

export function Privacy() {
  return <PolicyPage kind="privacy" />;
}

export function Refund() {
  return <PolicyPage kind="refund" />;
}

type PolicyKind = "terms" | "privacy" | "refund";
const SECTIONS = { terms: termsSections, privacy: privacySections, refund: refundSections };

/** Terms, privacy policy or refund policy: sections, then the seller details. */
function PolicyPage({ kind }: { kind: PolicyKind }) {
  const { lang, t } = useI18n();
  const sections = SECTIONS[kind][lang];
  const title =
    kind === "privacy" ? "privacyTitle" : kind === "refund" ? "refundTitle" : CREDITS_ENABLED ? "termsTitle" : "footerTerms";
  return (
    <PageShell title={t(title)} backHref={kind !== "privacy" && CREDITS_ENABLED ? "/store/" : "/"}>
      <article className="flex flex-col gap-4 break-keep">
        <p className="tabular px-1 text-xs text-white/55">
          {t("termsUpdated").replace(
            "{date}",
            kind === "privacy" ? PRIVACY_DATE : kind === "refund" ? CREDIT_TERMS_DATE : TERMS_DATE,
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
        {kind !== "privacy" && (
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
