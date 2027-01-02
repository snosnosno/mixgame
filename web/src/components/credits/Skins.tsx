"use client";

import { useEffect, useState } from "react";
import { CREDIT_WON, isAvatarId, isTableSkinId, passesFor, SKIN_DAYS, SKIN_SERIES, SKINS, type SkinDays, type SkinId, type SkinItem, type SkinProduct, type TableSkinId } from "@/credits/catalog";
import { skinUntil } from "@/credits/ledger";
import { useI18n } from "@/i18n/useI18n";
import { paintTheme, takeOff, useActiveAvatar, useActiveCard, useActiveChips, useActiveTheme, useCredits, wear } from "@/stores/credits";
import { Avatar } from "../Avatar";
import { skinArt } from "../skinArt";
import { won } from "./Credits";
import type { useShop } from "./useShop";

const SHAPE = { card: "h-28 w-auto rounded-[6px] shadow-card", chip: "h-24 w-24 drop-shadow-[0_6px_8px_rgb(0_0_0/0.5)]", table: "h-28 w-full rounded-xl object-cover" } as const;

function SkinPicture({ id }: { id: SkinId }) {
  const { slot } = SKINS.find((s) => s.id === id)!;
  return (
    <span className="flex h-28 w-full items-center justify-center">
      {/* eslint-disable-next-line @next/next/no-img-element -- static export: no image server */}
      {isAvatarId(id) ? <Avatar id={id} className="h-24 w-24" /> : <img src={skinArt(id)} alt="" loading="lazy" decoding="async" className={SHAPE[slot as keyof typeof SHAPE]} />}
    </span>
  );
}

const avatarOf = (series: string) => SKINS.filter((s) => s.series === series).map((s) => s.id).find(isAvatarId)!;

/** Skins sold for money for 1, 7 or 30 days, by series: each part, then the set. What is running is put on, taken off and extended here. */
export function Skins({ shop, onBuy }: { shop: ReturnType<typeof useShop>; onBuy: (p: SkinProduct) => void }) {
  const { lang, t } = useI18n();
  const entries = useCredits((s) => s.entries);
  const theme = useActiveTheme();
  const worn: readonly (string | null)[] = [theme, useActiveCard(), useActiveChips(), useActiveAvatar()];
  const [days, setDays] = useState<SkinDays>(7);
  const [series, setSeries] = useState<(typeof SKIN_SERIES)[number]>(SKIN_SERIES[0]);
  const [preview, setPreview] = useState<TableSkinId | null>(null);
  useEffect(() => {
    if (!preview) return;
    paintTheme(preview);
    return () => paintTheme(theme);
  }, [preview, theme]);

  const now = new Date().toISOString();
  const passOf = (item: SkinItem) => passesFor(item).find((p) => p.days === days)!;
  const nameOf = (item: SkinItem) => t(`skin_${item}`);
  const pass = (n: number) => t("skinPass").replace("{n}", String(n));
  const date = (iso: string) => new Date(iso).toLocaleString(lang === "ko" ? "ko-KR" : "en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const buyButton = (p: SkinProduct, more = false) => (
    <button
      type="button"
      className={`${more ? "btn-ghost" : "btn-primary"} tabular h-11 w-full px-2 py-0 text-sm`}
      aria-label={`${nameOf(p.item)} ${pass(p.days)} ${t(more ? "skinExtend" : "buyAt").replace("{price}", shop.price(p))}`}
      disabled={!shop.sells(p)}
      onClick={() => onBuy(p)}
    >
      {more ? t("skinExtend").replace("{price}", shop.price(p)) : shop.price(p)}
    </button>
  );
  const bonus = (p: SkinProduct) => <span className="tabular text-sm font-extrabold text-gold-200">{t("skinPlus").replace("{n}", String(p.credits))}</span>;

  const parts = SKINS.filter((s) => s.series === series);
  const set = passOf(`${series}-set`);
  const running = parts.some((s) => skinUntil(entries, s.id, now));

  return (
    <section id="skins" className="panel flex scroll-mt-4 flex-col gap-4 p-4" aria-labelledby="skins-title">
      <h2 id="skins-title" className="text-lg font-extrabold">
        {t("skinTitle")}
      </h2>
      <p className="text-sm leading-snug text-white/80">{t("skinBody")}</p>
      <div role="group" aria-label={t("skinDays")} className="grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-felt-950/50 p-1">
        {SKIN_DAYS.map((d) => (
          <button key={d} type="button" aria-pressed={days === d} onClick={() => setDays(d)} className={`h-11 rounded-lg text-sm font-extrabold transition active:scale-95 ${days === d ? "bg-gradient-to-b from-gold-300 to-gold-500 text-felt-950" : "text-white/85 hover:bg-white/10"}`}>
            {pass(d)}
          </button>
        ))}
      </div>
      <div role="group" aria-label={t("skinSeries")} className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        {SKIN_SERIES.map((name) => (
          <button key={name} type="button" aria-pressed={series === name} onClick={() => setSeries(name)} className={`flex flex-col items-center gap-1 rounded-2xl border px-1 py-2 text-sm font-extrabold transition active:scale-95 ${series === name ? "border-gold-300 bg-gold-400/15 text-gold-100" : "border-white/10 text-white/80 hover:border-gold-400/40"}`}>
            <Avatar id={avatarOf(name)} className="h-14 w-14" />
            {t(`skinSeries_${name}`)}
          </button>
        ))}
      </div>
      <section aria-labelledby={`skins-${series}`} className="flex flex-col gap-3 border-t border-white/10 pt-4">
        <h3 id={`skins-${series}`} className="font-extrabold text-gold-200">
          {t(`skinSeries_${series}`)}
        </h3>
        <div className="flex flex-col gap-3 rounded-2xl border border-gold-400/40 bg-gold-400/10 p-3 sm:flex-row sm:items-center">
          <span aria-hidden className="relative block h-36 shrink-0 overflow-hidden rounded-xl sm:w-72">
            {/* eslint-disable-next-line @next/next/no-img-element -- static export: no image server */}
            <img src={skinArt(`${series}-table`)} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
            <span className="absolute inset-0 flex items-center justify-center gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={skinArt(`${series}-card`)} alt="" loading="lazy" decoding="async" className="h-24 w-auto -rotate-6 rounded-[5px] shadow-card" />
              <Avatar id={avatarOf(series)} className="h-20 w-20" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={skinArt(`${series}-chip`)} alt="" loading="lazy" decoding="async" className="h-16 w-16 drop-shadow-[0_4px_5px_rgb(0_0_0/0.6)]" />
            </span>
          </span>
          <span className="flex flex-1 flex-col">
            <b className="leading-tight">{nameOf(set.item)}</b>
            <span className="text-xs text-white/75">{t(running ? "skinPartOwned" : "skinSlot_set")}</span>
            {bonus(set)}
          </span>
          <span className="sm:w-36">{buyButton(set)}</span>
        </div>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {parts.map(({ id, slot }) => {
            const p = passOf(id);
            const until = skinUntil(entries, id, now);
            const on = worn.includes(id);
            return (
              <li key={id} className="flex flex-col items-center gap-2 rounded-2xl border border-white/10 bg-felt-950/35 p-3 text-center">
                <SkinPicture id={id} />
                <span className="flex flex-1 flex-col">
                  <b className="leading-tight">{nameOf(id)}</b>
                  <span className="text-xs text-white/65">{t(`skinSlot_${slot}`)}</span>
                  {until && <span className="tabular text-sm font-bold text-win">{t("skinUntil").replace("{date}", date(until))}</span>}
                  {bonus(p)}
                </span>
                {isTableSkinId(id) && !until && (
                  <button type="button" className="btn-ghost h-11 w-full px-2 py-0 text-sm" aria-pressed={preview === id} aria-label={`${nameOf(id)} ${t(preview === id ? "themePreviewOff" : "themePreview")}`} onClick={() => setPreview(preview === id ? null : id)}>
                    {t(preview === id ? "themePreviewOff" : "themePreview")}
                  </button>
                )}
                {until && (
                  <button type="button" className="btn-primary h-11 w-full px-2 py-0 text-sm" aria-label={`${nameOf(id)} ${t(on ? "skinTakeOff" : "themeUse")}`} onClick={() => (on ? takeOff(id) : wear([id]))}>
                    {t(on ? "skinTakeOff" : "themeUse")}
                  </button>
                )}
                {buyButton(p, until !== null)}
              </li>
            );
          })}
        </ul>
      </section>
      <p className="text-xs leading-snug text-white/60">
        {t("skinRuns").replace("{n}", String(days))} {t("refundSkin").replace("{won}", won(CREDIT_WON, lang))} {t("skinOnlyLooks")}
      </p>
    </section>
  );
}
