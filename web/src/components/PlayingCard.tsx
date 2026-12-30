import { useEffect } from "react";
import { FULL_DECK, prettyCard } from "@/poker/core/cards";
import { useI18n } from "@/i18n/useI18n";

/**
 * Card faces are Adrian Kennard's four-colour, large-index SVG deck (CC0), served from /cards.
 * Four colours (♠ black · ♥ red · ♦ blue · ♣ green) make flushes easy to read.
 */
const SUIT_NAMES = { S: "♠", H: "♥", D: "♦", C: "♣" } as const;

let preloaded = false;
/**
 * Warm the browser cache with all 52 faces (~210 KB gzip) so the first deal doesn't pop in.
 * Low priority, after the page is idle, so the start screen's own requests go first; once the
 * service worker has precached /cards these come from the cache.
 */
export function usePreloadDeck() {
  useEffect(() => {
    if (preloaded) return;
    // Phones on a data saver: cards load as they are dealt instead.
    if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return;
    preloaded = true;
    const load = () => {
      for (const c of FULL_DECK) {
        const img = new Image();
        img.fetchPriority = "low";
        img.decoding = "async";
        img.src = `/cards/${c}.svg`;
      }
    };
    if ("requestIdleCallback" in window) requestIdleCallback(load, { timeout: 1500 });
    else setTimeout(load, 200);
  }, []);
}

interface Props {
  code: string;
  /** Card width in px (height is 1.4x). */
  width?: number;
  highlight?: boolean;
  dim?: boolean;
  /** Position in a deal, for a staggered deal-in animation. */
  dealIndex?: number;
  className?: string;
}

export function PlayingCard({ code, width = 56, highlight, dim, dealIndex, className = "" }: Props) {
  const suit = code.slice(-1) as keyof typeof SUIT_NAMES;
  const rank = code.slice(0, -1);
  const { t } = useI18n();
  const name = SUIT_NAMES[suit] ? t("cardName").replace("{rank}", rank).replace("{suit}", t(`suit${suit}`)) : code;
  return (
    <div
      role="img"
      aria-label={name}
      style={{
        width,
        height: width * 1.4,
        fontSize: width,
        animationDelay: dealIndex !== undefined ? `${dealIndex * 45}ms` : undefined,
        boxShadow: highlight
          ? "0 0 0 0.04em var(--color-gold-300), 0 0 0.35em 0.06em rgb(233 185 73 / 0.75), var(--shadow-card)"
          : "var(--shadow-card)",
      }}
      className={`relative shrink-0 select-none overflow-hidden rounded-[0.05em] bg-[#fffefa] transition-[box-shadow,transform] duration-200
        ${highlight ? "-translate-y-[0.06em]" : ""} ${dealIndex !== undefined ? "animate-deal" : ""} ${className}`}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- static SVG, no optimisation needed */}
      <img src={`/cards/${code}.svg`} alt="" draggable={false} decoding="async" className="block h-full w-full" />
      {/* dimmed cards stay opaque so overlapping cards never show through */}
      {dim && <div className="absolute inset-0 bg-felt-950/50" />}
    </div>
  );
}

export function CardBack({ width = 56, className = "", style }: { width?: number; className?: string; style?: React.CSSProperties }) {
  return (
    <div
      aria-hidden
      style={{ width, height: width * 1.4, fontSize: width, boxShadow: "var(--shadow-card)", ...style }}
      className={`relative shrink-0 overflow-hidden rounded-[0.05em] bg-ivory p-[0.05em] ${className}`}
    >
      <div
        className="h-full w-full rounded-[0.03em] border-[0.02em] border-gold-400/70"
        style={{
          backgroundColor: "var(--color-felt-700)",
          backgroundImage:
            "repeating-linear-gradient(45deg, rgb(233 185 73 / 0.28) 0 1px, transparent 1px 7px), repeating-linear-gradient(-45deg, rgb(233 185 73 / 0.28) 0 1px, transparent 1px 7px)",
        }}
      />
    </div>
  );
}

/**
 * A stud hand in front of a seat on a betting table: the two down cards tucked together, the
 * face-up cards overlapped so each one's index shows, and (7th street) one more down card.
 */
export function SeatStudCards({ up, down7, width }: { up: readonly string[]; down7: boolean; width: number }) {
  const { t } = useI18n();
  const tuck = -width * 0.8;
  const step = -width * 0.38;
  return (
    <span className="mt-0.5 flex justify-center" role="group" aria-label={t("upCardsSr").replace("{cards}", up.map(prettyCard).join(" "))}>
      <CardBack width={width} />
      <CardBack width={width} style={{ marginLeft: tuck }} />
      {up.map((c, k) => (
        <span key={c} style={{ marginLeft: k === 0 ? width * 0.1 : step }}>
          <PlayingCard code={c} width={width} />
        </span>
      ))}
      {down7 && <CardBack width={width} style={{ marginLeft: step }} />}
    </span>
  );
}
