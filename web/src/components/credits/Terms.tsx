"use client";

import { useI18n } from "@/i18n/useI18n";
import { privacySections, refundSections, termsSections } from "@/i18n/legal";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { Article } from "../Article";
import { LinkList, LinkRow } from "../LinkRow";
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
const TITLES = { terms: CREDITS_ENABLED ? "termsTitle" : "footerTerms", privacy: "privacyTitle", refund: "refundTitle" } as const;

/** Terms, privacy policy or refund policy: sections, then the seller details. */
function PolicyPage({ kind }: { kind: PolicyKind }) {
  const { lang, t } = useI18n();
  const sections = SECTIONS[kind][lang];
  const title = TITLES[kind];
  const others = (["terms", "refund", "privacy"] as const).filter((k) => k !== kind && (k !== "refund" || CREDITS_ENABLED));
  return (
    <PageShell title={t(title)} article backHref={kind !== "privacy" && CREDITS_ENABLED ? "/store/" : "/"}>
      <Article
        sections={sections}
        contentsOnPhone={sections.length > 4}
        header={
          <p className="tabular px-1 text-[13px] text-white/70">
            {t("termsUpdated").replace(
              "{date}",
              kind === "privacy" ? PRIVACY_DATE : kind === "refund" ? CREDIT_TERMS_DATE : TERMS_DATE,
            )}
          </p>
        }
      >
        <BusinessPanel />
        <nav aria-label={t("otherPolicies")}>
          <LinkList>
            {others.map((o) => (
              <li key={o}>
                <LinkRow href={`/${o}/`} title={t(TITLES[o])} />
              </li>
            ))}
          </LinkList>
        </nav>
      </Article>
    </PageShell>
  );
}
