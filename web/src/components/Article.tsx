import type { ReactNode } from "react";
import { useI18n } from "@/i18n/useI18n";

type Section = { title: string; points: string[] };

const sectionId = (i: number) => `s${i + 1}`;
const STEPS = "①②③④⑤⑥⑦⑧⑨";

/** Jump links to the sections of a long text. */
function Contents({ sections, className = "" }: { sections: Section[]; className?: string }) {
  const { t } = useI18n();
  return (
    <nav aria-label={t("contents")} className={`panel p-3 ${className}`}>
      <p aria-hidden className="eyebrow px-2 pb-1">{t("contents")}</p>
      <ol className="grid grid-cols-2 gap-x-2 lg:grid-cols-1">
        {sections.map((s, i) => (
          <li key={s.title}>
            <a href={`#${sectionId(i)}`} className="flex min-h-11 items-center rounded-xl px-2 py-1 text-sm font-bold leading-snug text-white/85 transition hover:bg-white/[0.06] hover:text-gold-200">
              {s.title}
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Keeps a hand such as A-A-K-9-6 on one line (a word joiner after each dash). */
const unbroken = (text: string) => text.replace(/\b(?:[AKQJ2-9]|10)(?:-(?:[AKQJ2-9]|10)\b){2,}/g, (hand) => hand.replaceAll("-", "-\u2060"));

/** A point that starts with ① is a step: its number takes the place of the dot. */
export function Point({ text }: { text: string }) {
  const step = STEPS.indexOf(text[0]) + 1;
  return (
    <li className="flex gap-2.5">
      {step > 0 ? (
        <span className="tabular mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold-400 text-xs font-extrabold text-felt-950">{step}</span>
      ) : (
        <span aria-hidden className="mt-[0.6rem] h-1.5 w-1.5 shrink-0 rounded-full bg-gold-400" />
      )}
      <span className="min-w-0">{unbroken(step > 0 ? text.slice(1).trimStart() : text)}</span>
    </li>
  );
}

/**
 * A long text (rule guide, terms, privacy): the sections, and their contents beside them on a computer.
 * On a phone the contents come first when there is a lot to scroll through (`contentsOnPhone`).
 */
export function Article({
  header,
  sections,
  contentsOnPhone,
  aside,
  children,
}: {
  header: ReactNode;
  sections: Section[];
  contentsOnPhone?: boolean;
  /** Under the contents on a computer, after the text on a phone. */
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <article className="grid gap-3 break-keep lg:grid-cols-[minmax(0,1fr)_17rem] lg:items-start lg:gap-x-6">
      <div className="lg:col-span-2">{header}</div>
      {contentsOnPhone && <Contents sections={sections} className="lg:hidden" />}
      <div className="panel min-w-0 divide-y divide-white/[0.07]">
        {sections.map((s, i) => (
          <section key={s.title} id={sectionId(i)} className="scroll-mt-16 p-4 sm:p-5">
            <h2 className="mb-2 text-[17px] font-extrabold leading-snug">{s.title}</h2>
            <ul className="space-y-2 text-[15px] leading-relaxed text-white/85">
              {s.points.map((p) => (
                <Point key={p} text={p} />
              ))}
            </ul>
          </section>
        ))}
      </div>
      <div className="flex flex-col gap-4 lg:sticky lg:top-20">
        <Contents sections={sections} className="max-lg:hidden" />
        {aside}
      </div>
      {children && <div className="flex min-w-0 flex-col gap-4 lg:col-start-1">{children}</div>}
    </article>
  );
}
