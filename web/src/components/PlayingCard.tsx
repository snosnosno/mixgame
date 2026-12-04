import type { Suit } from "@/lib/game/cards";
import { SuitIcon } from "./SuitIcon";

/** Four-colour deck: suits are easy to tell apart when reading flushes. */
const suitColor: Record<Suit, string> = {
  S: "text-suit-spade",
  H: "text-suit-heart",
  D: "text-suit-diamond",
  C: "text-suit-club",
};

const FACES = new Set(["J", "Q", "K"]);

interface Props {
  code: string;
  /** Card width in px (height is 1.4x). Everything inside scales with it. */
  width?: number;
  highlight?: boolean;
  dim?: boolean;
  /** Position in a deal, for a staggered deal-in animation. */
  dealIndex?: number;
  className?: string;
}

export function PlayingCard({ code, width = 56, highlight, dim, dealIndex, className = "" }: Props) {
  const suit = code.slice(-1) as Suit;
  const rank = code.slice(0, -1);
  const isFace = FACES.has(rank);
  const isTen = rank === "10";
  return (
    <div
      role="img"
      aria-label={`${rank}${suit}`}
      style={{
        width,
        height: width * 1.4,
        fontSize: width,
        animationDelay: dealIndex !== undefined ? `${dealIndex * 45}ms` : undefined,
        boxShadow: highlight
          ? "0 0 0 0.05em var(--color-gold-300), 0 0 0.35em 0.06em rgb(233 185 73 / 0.75), var(--shadow-card)"
          : "var(--shadow-card)",
      }}
      className={`relative shrink-0 select-none overflow-hidden rounded-[0.09em] bg-ivory transition-[box-shadow,opacity,transform] duration-200
        ${highlight ? "-translate-y-[0.06em]" : ""} 
        ${dealIndex !== undefined ? "animate-deal" : ""} ${suitColor[suit]} ${className}`}
    >
      {/* subtle card-stock gradient + inner edge */}
      <div className="pointer-events-none absolute inset-0 rounded-[inherit] bg-gradient-to-br from-white via-ivory to-ivory-edge/60 ring-1 ring-inset ring-black/10" />

      {/* top-left index: the part that stays visible when cards overlap */}
      <div className="absolute left-[0.07em] top-[0.06em] flex w-[0.3em] flex-col items-center leading-none">
        <span className={`font-extrabold ${isTen ? "-tracking-[0.08em] text-[0.27em]" : "text-[0.32em]"}`}>{rank}</span>
        <SuitIcon suit={suit} className="mt-[0.03em] h-[0.2em] w-[0.2em]" />
      </div>

      {/* centre art */}
      {isFace ? (
        <div className="absolute inset-[0.2em_0.12em_0.16em_0.33em] flex flex-col items-center justify-center rounded-[0.05em] border-[0.018em] border-current/40 bg-current/[0.06]">
          <span className="font-serif text-[0.42em] font-black leading-none">{rank}</span>
          <SuitIcon suit={suit} className="mt-[0.04em] h-[0.26em] w-[0.26em]" />
        </div>
      ) : (
        <SuitIcon
          suit={suit}
          className={`absolute ${rank === "A" ? "bottom-[0.24em] right-[0.1em] h-[0.6em] w-[0.6em]" : "bottom-[0.18em] right-[0.1em] h-[0.5em] w-[0.5em]"}`}
        />
      )}

      {/* bottom-right index, upside down */}
      <div className="absolute bottom-[0.06em] right-[0.07em] flex rotate-180 flex-col items-center leading-none opacity-80">
        <span className={`font-extrabold ${isTen ? "-tracking-[0.08em] text-[0.16em]" : "text-[0.18em]"}`}>{rank}</span>
      </div>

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
      className={`relative shrink-0 overflow-hidden rounded-[0.09em] bg-ivory p-[0.05em] ${className}`}
    >
      <div
        className="h-full w-full rounded-[0.06em] border-[0.02em] border-gold-400/70"
        style={{
          backgroundColor: "var(--color-felt-700)",
          backgroundImage:
            "repeating-linear-gradient(45deg, rgb(233 185 73 / 0.28) 0 1px, transparent 1px 7px), repeating-linear-gradient(-45deg, rgb(233 185 73 / 0.28) 0 1px, transparent 1px 7px)",
        }}
      />
    </div>
  );
}

/** A player's hand, slightly overlapped. */
export function CardRow({
  cards,
  width = 48,
  overlap = 0.3,
  highlightCards,
  dimOthers,
  deal,
}: {
  cards: string[];
  width?: number;
  overlap?: number;
  highlightCards?: string[];
  /** Dim cards that are not highlighted (shows which 2 hole cards play). */
  dimOthers?: boolean;
  deal?: boolean;
}) {
  return (
    <div className="flex justify-center">
      {cards.map((c, i) => {
        const hi = highlightCards?.includes(c);
        return (
          <div key={c} style={{ marginLeft: i === 0 ? 0 : -width * overlap, zIndex: i }}>
            <PlayingCard code={c} width={width} highlight={hi} dim={dimOthers && highlightCards && !hi} dealIndex={deal ? i : undefined} />
          </div>
        );
      })}
    </div>
  );
}
