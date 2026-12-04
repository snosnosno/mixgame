import { rankLabel, suitSymbol } from "@/lib/game/cards";

/** Four-colour deck: suits are easy to tell apart when reading flushes. */
const suitColor: Record<string, string> = {
  S: "text-suit-spade",
  H: "text-suit-heart",
  D: "text-suit-diamond",
  C: "text-suit-club",
};

interface Props {
  code: string;
  /** Card width in px (height is 1.4x). */
  width?: number;
  highlight?: boolean;
  dim?: boolean;
  className?: string;
}

export function PlayingCard({ code, width = 56, highlight, dim, className = "" }: Props) {
  const color = suitColor[code.slice(-1)];
  const rank = rankLabel(code);
  const suit = suitSymbol(code);
  return (
    <div
      role="img"
      aria-label={`${rank}${suit}`}
      style={{ width, height: width * 1.4, fontSize: width * 0.36 }}
      className={`relative shrink-0 select-none rounded-[0.18em] bg-white shadow-md ring-1 ring-black/10 transition
        ${highlight ? "ring-4 ring-gold-400" : ""} ${dim ? "opacity-40" : ""} ${color} ${className}`}
    >
      <span className="absolute left-[0.18em] top-[0.08em] font-extrabold leading-none tracking-tighter">{rank}</span>
      <span className="absolute left-[0.2em] top-[1.05em] text-[0.7em] leading-none">{suit}</span>
      <span className="absolute bottom-[0.12em] right-[0.18em] text-[1.35em] leading-none">{suit}</span>
    </div>
  );
}

/** A player's hand, slightly overlapped. */
export function CardRow({
  cards,
  width = 48,
  overlap = 0.3,
  highlightCards,
}: {
  cards: string[];
  width?: number;
  overlap?: number;
  highlightCards?: string[];
}) {
  return (
    <div className="flex justify-center">
      {cards.map((c, i) => (
        <div key={c} style={{ marginLeft: i === 0 ? 0 : -width * overlap }}>
          <PlayingCard code={c} width={width} highlight={highlightCards?.includes(c)} />
        </div>
      ))}
    </div>
  );
}
