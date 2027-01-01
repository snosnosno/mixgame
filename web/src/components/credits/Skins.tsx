"use client";

import { useEffect, useRef, useState } from "react";
import { CREDIT_WON, isAvatarId, isCardSkinId, isTableSkinId, SKIN_PRODUCTS, SKIN_SERIES, SKINS, type CardSkinId, type SkinId, type SkinProduct, type TableSkinId } from "@/credits/catalog";
import { canBuy } from "@/credits/client";
import { ownedSkins } from "@/credits/ledger";
import { useI18n } from "@/i18n/useI18n";
import { paintTheme, takeOff, useActiveAvatar, useActiveCard, useActiveTheme, useCredits, wear } from "@/stores/credits";
import { Avatar } from "../Avatar";
import { drawCardBack } from "../dealing/cardBackArt";
import { useProductName, won } from "./Credits";

/** The back as the 3D table draws it. */
function CardPicture({ id, className = "" }: { id: CardSkinId; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = ref.current;
    const g = el?.getContext("2d");
    if (!el || !g) return;
    g.reset();
    drawCardBack(g, el.width, el.height, id);
  }, [id]);
  return <canvas ref={ref} width={254} height={356} aria-hidden className={`rounded-[5%] shadow-card ${className}`} />;
}

const TablePicture = ({ id, className = "" }: { id: TableSkinId; className?: string }) => (
  <span aria-hidden data-theme={id} className={`block rounded-full bg-[radial-gradient(ellipse_at_center,var(--color-felt-500),var(--color-felt-900))] ring-4 ring-[#2a1a10] ${className}`} />
);

function SkinPicture({ id }: { id: SkinId }) {
  return (
    <span className="flex h-28 w-full items-center justify-center">
      {isCardSkinId(id) ? <CardPicture id={id} className="h-28 w-20" /> : isTableSkinId(id) ? <TablePicture id={id} className="h-16 w-full max-w-32" /> : isAvatarId(id) && <Avatar id={id} className="h-24 w-24" />}
    </span>
  );
}

/** Skins sold for money, by series: the set first, then each of its parts. What is owned is put on and taken off here. */
export function Skins({ onBuy }: { onBuy: (p: SkinProduct) => void }) {
  const { lang, t } = useI18n();
  const entries = useCredits((s) => s.entries);
  const owned = ownedSkins(entries);
  const nameOf = useProductName();
  const theme = useActiveTheme();
  const worn: readonly (string | null)[] = [theme, useActiveCard(), useActiveAvatar()];
  const [preview, setPreview] = useState<TableSkinId | null>(null);
  useEffect(() => {
    if (!preview) return;
    paintTheme(preview);
    return () => paintTheme(theme);
  }, [preview, theme]);

  const buyButton = (p: SkinProduct) => (
    <button type="button" className="btn-primary h-11 w-full px-2 py-0 text-sm" aria-label={`${nameOf(p)} ${t("buyAt").replace("{price}", won(p.price, lang))}`} disabled={!canBuy()} onClick={() => onBuy(p)}>
      {won(p.price, lang)}
    </button>
  );
  const bonus = (p: SkinProduct) => <span className="tabular text-sm font-extrabold text-gold-200">{t("skinPlus").replace("{n}", String(p.credits))}</span>;

  return (
    <section id="skins" className="panel flex scroll-mt-4 flex-col gap-4 p-4" aria-labelledby="skins-title">
      <h2 id="skins-title" className="text-lg font-extrabold">
        {t("skinTitle")}
      </h2>
      <p className="text-sm leading-snug text-white/80">{t("skinBody")}</p>
      {SKIN_SERIES.map((series) => {
        const parts = SKINS.filter((s) => s.series === series);
        const set = SKIN_PRODUCTS.find((p) => p.id === `${series}-set`)!;
        const have = parts.filter((s) => owned.has(s.id)).length;
        return (
          <section key={series} aria-labelledby={`skins-${series}`} className="flex flex-col gap-3 border-t border-white/10 pt-4">
            <h3 id={`skins-${series}`} className="font-extrabold text-gold-200">
              {t(`skinSeries_${series}`)}
            </h3>
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {parts.map(({ id, slot }) => {
                const p = SKIN_PRODUCTS.find((x) => x.id === id)!;
                const on = worn.includes(id);
                return (
                  <li key={id} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-felt-950/35 p-3 text-center">
                    <SkinPicture id={id} />
                    <span className="flex flex-1 flex-col">
                      <b className="leading-tight">{nameOf(p)}</b>
                      <span className="text-xs text-white/65">{t(`skinSlot_${slot}`)}</span>
                      {owned.has(id) ? <span className="text-sm font-bold text-win">{t(on ? "themeInUse" : "skinOwned")}</span> : bonus(p)}
                    </span>
                    {isTableSkinId(id) && !owned.has(id) && (
                      <button type="button" className="btn-ghost h-11 w-full px-2 py-0 text-sm" aria-pressed={preview === id} aria-label={`${nameOf(p)} ${t(preview === id ? "themePreviewOff" : "themePreview")}`} onClick={() => setPreview(preview === id ? null : id)}>
                        {t(preview === id ? "themePreviewOff" : "themePreview")}
                      </button>
                    )}
                    {owned.has(id) ? (
                      <button type="button" className="btn-ghost h-11 w-full px-2 py-0 text-sm" aria-label={`${nameOf(p)} ${t(on ? "skinTakeOff" : "themeUse")}`} onClick={() => (on ? takeOff(id) : wear([id]))}>
                        {t(on ? "skinTakeOff" : "themeUse")}
                      </button>
                    ) : (
                      buyButton(p)
                    )}
                  </li>
                );
              })}
              {have < parts.length && (
                <li className="flex flex-col items-center gap-2 rounded-2xl border border-gold-400/40 bg-gold-400/10 p-3 text-center">
                  <span className="relative flex h-28 w-full items-center justify-center">
                    <TablePicture id={`${series}-table`} className="h-16 w-full max-w-32" />
                    <span className="absolute inset-0 flex items-center justify-center gap-1">
                      <CardPicture id={`${series}-card`} className="h-20 w-auto -rotate-6" />
                      <Avatar id={series === "midnight" ? "midnight-owl" : "royal-fox"} className="h-14 w-14" />
                    </span>
                  </span>
                  <span className="flex flex-1 flex-col">
                    <b className="leading-tight">{nameOf(set)}</b>
                    <span className="text-xs text-white/65">{t(have > 0 ? "skinPartOwned" : "skinSlot_set")}</span>
                    {bonus(set)}
                  </span>
                  {buyButton(set)}
                </li>
              )}
            </ul>
          </section>
        );
      })}
      <p className="text-xs leading-snug text-white/60">
        {t("refundSkin").replace("{won}", won(CREDIT_WON, lang))} {t("skinOnlyLooks")}
      </p>
    </section>
  );
}
