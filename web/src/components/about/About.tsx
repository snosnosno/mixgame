"use client";

import Link from "next/link";
import { columnOf } from "@/stats/stats";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { BUSINESS } from "@/lib/business";
import { VARIANTS } from "@/poker/variants/registry";
import { playableDrills } from "@/drills/registry";
import { PageShell } from "../Shell";
import { IconCalendar, IconCheck, IconCrown, IconInfo } from "../Icons";

/** Every drill the app has, in the order games list them. */
/** The bet amounts go by one name. */
const DRILLS = [...new Set(VARIANTS.flatMap((v) => playableDrills(v)).map(columnOf))];

/** A page to send to card rooms and academies: what the app is, for whom, on what rules. */
export function About() {
  const { t } = useI18n();
  const list = (key: MessageKey) => t(key).split("|");
  const section = "flex flex-col gap-2 p-4 text-left";
  return (
    <PageShell title={t("aboutTitle")} icon={<IconInfo className="h-5 w-5" />} backHref="/">
      <div className="mx-auto flex w-full max-w-xl animate-fade-up flex-col gap-3">
        <div className="flex flex-col items-center gap-3 px-2 pt-2 text-center">
          {/* eslint-disable-next-line @next/next/no-img-element -- static svg logo */}
          <img src="/logo.svg" alt="" width={64} height={64} className="h-16 w-16" />
          <p className="text-balance break-keep text-[15px] leading-relaxed text-white/85">{t("aboutLead")}</p>
          <p className="tabular rounded-full bg-gold-400/10 px-4 py-1 text-sm font-extrabold text-gold-200">
            {t("aboutStats").replace("{games}", String(VARIANTS.length)).replace("{drills}", String(DRILLS.length))}
          </p>
        </div>

        <div className="panel divide-y divide-white/[0.07]">
        <section className={section}>
          <h2 className="text-[17px] font-extrabold">{t("aboutWhoTitle")}</h2>
          <ul className="space-y-1.5 text-sm leading-snug">
            {list("aboutWho").map((x) => {
              const [who, what] = x.split(": ");
              return (
                <li key={x} className="break-keep">
                  <b className="text-gold-200">{who}</b>
                  {what && <span className="text-white/80">: {what}</span>}
                </li>
              );
            })}
          </ul>
        </section>

        <section className={section}>
          <h2 className="text-[17px] font-extrabold">{t("aboutWhatTitle")}</h2>
          <p className="text-sm text-white/75">{t("aboutWhatIntro")}</p>
          <ul className="flex flex-wrap gap-1.5">
            {DRILLS.map((d) => (
              <li key={d} className="rounded-full bg-white/[0.05] px-3 py-1 text-xs font-bold text-white/85">
                {t(`drill_${d}` as MessageKey)}
              </li>
            ))}
          </ul>
        </section>

        <section className={section}>
          <h2 className="text-[17px] font-extrabold">{t("aboutFeaturesTitle")}</h2>
          <ul className="space-y-1.5 text-sm">
            {list("aboutFeatures").map((x) => (
              <li key={x} className="flex items-start gap-2 break-keep">
                <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-gold-300" />
                <span>{x}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className={section}>
          <h2 className="text-[17px] font-extrabold">{t("aboutRulesTitle")}</h2>
          <p className="break-keep text-sm leading-relaxed text-white/80">{t("aboutRules")}</p>
          <Link href="/learn/" className="text-sm font-bold text-gold-300 underline underline-offset-4">
            {t("learnTitle")}
          </Link>
        </section>

        {BUSINESS.email && (
          <section className={section}>
            <h2 className="text-[17px] font-extrabold">{t("aboutContactTitle")}</h2>
            <p className="break-keep text-sm text-white/80">{t("aboutContact")}</p>
            <a href={`mailto:${BUSINESS.email}`} className="text-sm font-bold text-gold-300 underline underline-offset-4">
              {BUSINESS.email}
            </a>
          </section>
        )}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row">
          <Link href="/daily/" className="btn-primary flex-1">
            <IconCalendar className="h-4 w-4" /> {t("aboutStart")}
          </Link>
          <Link href="/exam/" className="btn-ghost flex-1">
            <IconCrown className="h-4 w-4" /> {t("examTitle")}
          </Link>
        </div>
      </div>
    </PageShell>
  );
}
