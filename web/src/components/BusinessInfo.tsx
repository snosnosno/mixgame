"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/useI18n";
import { CREDITS_ENABLED } from "@/credits/enabled";
import { BUSINESS, BUSINESS_CHECK_URL } from "@/lib/business";

/** The seller details as label/value rows (전자상거래법 제10조). */
function useRows() {
  const { lang, t } = useI18n();
  return [
    [t("bizName"), BUSINESS.name[lang]],
    [t("bizOwner"), BUSINESS.owner[lang]],
    [t("bizRegNo"), BUSINESS.regNo],
    [t("bizMailOrder"), BUSINESS.mailOrderNo],
    [t("bizAddress"), BUSINESS.address[lang]],
    ...(BUSINESS.phone ? [[t("bizPhone"), BUSINESS.phone]] : []),
    ...(BUSINESS.email ? [[t("bizEmail"), BUSINESS.email]] : []),
    [t("bizHosting"), BUSINESS.hosting],
  ] as [string, string][];
}

/** Full panel, for the terms and the privacy policy. */
export function BusinessPanel() {
  const { t } = useI18n();
  const rows = useRows();
  return (
    <section className="panel p-4 text-sm" aria-labelledby="business-title">
      <h2 id="business-title" className="mb-2 text-lg font-extrabold">
        {t("termsBusiness")}
      </h2>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-white/55">{k}</dt>
            <dd className="text-white/85">
              {k === t("bizEmail") ? (
                <a className="font-bold text-gold-300 underline" href={`mailto:${v}`}>
                  {v}
                </a>
              ) : (
                v
              )}
            </dd>
          </div>
        ))}
      </dl>
      <a className="mt-2 inline-block text-xs font-bold text-gold-300 underline" href={BUSINESS_CHECK_URL} target="_blank" rel="noopener noreferrer">
        {t("bizCheck")} ↗
      </a>
    </section>
  );
}

/** For the home screen's footer: links, then the seller details in one paragraph. */
export function BusinessFooter() {
  const { t } = useI18n();
  const rows = useRows();
  return (
    <div className="mt-2 border-t border-white/[0.08] px-1 pt-4 text-[11px] leading-relaxed text-white/45">
      <nav className="mb-1 flex flex-wrap gap-x-4 text-xs font-bold text-white/70">
        <Link href="/about/" className="py-2.5 hover:text-white">
          {t("footerAbout")}
        </Link>
        <Link href="/terms/" className="py-2.5 hover:text-white">
          {t("footerTerms")}
        </Link>
        <Link href="/privacy/" className="py-2.5 text-gold-300 hover:text-gold-200">
          {t("privacyTitle")}
        </Link>
        {CREDITS_ENABLED && (
          <Link href="/refund/" className="py-2.5 hover:text-white">
            {t("refundTitle")}
          </Link>
        )}
        {CREDITS_ENABLED && (
          <Link href="/store/" className="py-2.5 hover:text-white">
            {t("storeTitle")}
          </Link>
        )}
      </nav>
      <p>
        {rows.map(([k, v], i) => (
          <span key={k}>
            {i > 0 && <span aria-hidden> · </span>}
            {k} {v}
          </span>
        ))}{" "}
        <a className="underline" href={BUSINESS_CHECK_URL} target="_blank" rel="noopener noreferrer">
          {t("bizCheck")}
        </a>
      </p>
    </div>
  );
}
