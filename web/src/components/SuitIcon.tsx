import type { Suit } from "@/lib/game/cards";

/** Suit shapes drawn in a 100x100 box. */
const paths: Record<Suit, React.ReactNode> = {
  H: <path d="M50 90C20 66 4 50 4 30 4 15 15 5 29 5c9 0 17 5 21 13 4-8 12-13 21-13 14 0 25 10 25 25 0 20-16 36-46 60Z" />,
  D: <path d="M50 3c10 16 24 32 38 47C74 65 60 81 50 97 40 81 26 65 12 50 26 35 40 19 50 3Z" />,
  S: (
    <path d="M50 4c13 19 44 33 44 57 0 13-10 22-22 22-8 0-15-4-19-10 1 10 5 17 14 23H33c9-6 13-13 14-23-4 6-11 10-19 10C16 83 6 74 6 61 6 37 37 23 50 4Z" />
  ),
  C: (
    <>
      <circle cx="50" cy="27" r="20" />
      <circle cx="27" cy="59" r="20" />
      <circle cx="73" cy="59" r="20" />
      <circle cx="50" cy="52" r="12" />
      <path d="M45 58c0 16-4 27-13 38h36c-9-11-13-22-13-38Z" />
    </>
  ),
};

export const SUIT_NAMES: Record<Suit, { ko: string; en: string }> = {
  S: { ko: "스페이드", en: "spades" },
  H: { ko: "하트", en: "hearts" },
  D: { ko: "다이아몬드", en: "diamonds" },
  C: { ko: "클로버", en: "clubs" },
};

export function SuitIcon({ suit, className = "", style }: { suit: Suit; className?: string; style?: React.CSSProperties }) {
  return (
    <svg viewBox="0 0 100 100" fill="currentColor" aria-hidden className={className} style={style}>
      {paths[suit]}
    </svg>
  );
}
