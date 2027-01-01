"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/useI18n";
import { LEARN_ARTICLES, learnArticle } from "@/i18n/learn";
import { PageShell } from "../Shell";
import { GROUPS, groupVariants } from "@/lib/groups";
import { IconBoardReading, IconCalculator, IconChevron, IconSidePots } from "../Icons";
import { LinkRow } from "../LinkRow";

/** /learn/, the third page of the menu: calculators, the rules of each game and every rule guide. */
export function LearnIndex() {
  const { lang, t } = useI18n();
  return (
    <PageShell title={t("tabRules")} icon={<IconBoardReading className="h-6 w-6" />} tab="rules">
      <div className="grid gap-5 break-keep lg:grid-cols-[1fr_1.25fr] lg:items-start lg:gap-6">
        <div className="flex flex-col gap-5">
          <section aria-labelledby="tools-title">
            <h2 id="tools-title" className="section-title mb-2 px-1">{t("rulesTools")}</h2>
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1">
              <li>
                <LinkRow href="/tools/pot-calculator/" title={t("potLimitCalculator")} hint={t("homeHint_potCalc")} Icon={IconCalculator} />
              </li>
              <li>
                <LinkRow href="/tools/side-pot-calculator/" title={t("sidePotCalculator")} hint={t("homeHint_sidePotCalc")} Icon={IconSidePots} />
              </li>
            </ul>
          </section>
          <section aria-labelledby="games-title">
            <h2 id="games-title" className="section-title mb-2 px-1">{t("rulesGames")}</h2>
            <dl className="panel divide-y divide-white/[0.07] px-3">
              {GROUPS.map((g) => (
                <div key={g.id} className="flex items-center gap-2 py-1.5">
                  <dt className="w-[5.25rem] shrink-0 text-sm font-extrabold leading-tight">{g.name[lang]}</dt>
                  <dd className="flex min-w-0 flex-1 gap-1">
                    {groupVariants(g).map((v) => (
                      <Link key={v.id} href={`/games/${v.id}/`} aria-label={v.name[lang]} className="inline-flex min-h-11 flex-1 items-center justify-center whitespace-nowrap rounded-xl bg-white/[0.06] px-1 text-[13px] font-bold text-white/90 transition hover:bg-white/[0.12] hover:text-gold-200 active:scale-95">
                        {v.short}
                      </Link>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        </div>
        <section aria-labelledby="guides-title">
          <h2 id="guides-title" className="section-title px-1">{t("learnTitle")}</h2>
          <p className="mb-2 mt-1 px-1 text-sm leading-snug text-white/75">{t("learnIntro")}</p>
          <ul className="panel divide-y divide-white/[0.07] overflow-hidden">
            {LEARN_ARTICLES.map((a) => (
              <li key={a.slug}>
                <Link href={`/learn/${a.slug}/`} className="group flex min-h-16 items-center gap-3 px-4 py-2.5 transition hover:bg-white/[0.05]">
                  <span className="min-w-0 flex-1">
                    <span className="block font-extrabold leading-snug tracking-tight">{a.title[lang]}</span>
                    <span className="line-clamp-1 text-[13px] leading-snug text-white/70">{a.summary[lang]}</span>
                  </span>
                  <IconChevron className="h-5 w-5 shrink-0 text-white/45 transition group-hover:translate-x-0.5 group-hover:text-gold-300" />
                </Link>
              </li>
            ))}
          </ul>
          <p className="mt-3 px-1 text-[13px] text-white/65">{t("learnBasis")}</p>
        </section>
      </div>
    </PageShell>
  );
}

/** /learn/<slug>/: one guide, then buttons to the practice that drills it. */
export function LearnPage({ slug }: { slug: string }) {
  const { lang, t } = useI18n();
  const a = learnArticle(slug)!;
  return (
    <PageShell title={t("learnTitle")} backHref="/learn/" titleTag="p">
      <article className="flex flex-col gap-4 break-keep">
        <header className="flex flex-col gap-2 px-1">
          <h1 className="text-balance text-2xl font-black leading-tight tracking-tight">{a.title[lang]}</h1>
          <p className="text-sm leading-snug text-white/75">{a.summary[lang]}</p>
        </header>
        {a.sections[lang].map((s) => (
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
        <section aria-label={t("learnPractice")} className="flex flex-col gap-2">
          <h2 className="eyebrow px-1">{t("learnPractice")}</h2>
          {a.practice.map((p, i) => (
            <Link key={p.href} href={p.href} className={i === 0 ? "btn-primary" : "btn-ghost"}>
              {p.label[lang]}
            </Link>
          ))}
        </section>
        <p className="px-1 text-xs text-white/55">{t("learnBasis")}</p>
        <Link href="/learn/" className="px-1 text-sm font-bold text-gold-300 underline-offset-4 hover:underline">
          {t("learnAll")} →
        </Link>
      </article>
    </PageShell>
  );
}
