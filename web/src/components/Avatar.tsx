import type { ReactNode } from "react";
import type { AvatarId } from "@/credits/catalog";

const INK = "#1a1420";

/** Waistcoat, shirt and bow tie: both of them are on shift. */
const Uniform = ({ vest, tie, pin }: { vest: string; tie: string; pin: string }) => (
  <>
    <path d="M14 100C15 80 30 72 50 72s35 8 36 28Z" fill={vest} />
    <path d="M38 73 50 96 62 73Z" fill="#f7f4ec" />
    <path d="m50 78-11-6v12Zm0 0 11-6v12Z" fill={tie} />
    <circle cx="50" cy="78" r="2.6" fill={tie} stroke={INK} strokeOpacity=".3" strokeWidth=".8" />
    <rect x="66" y="84" width="11" height="4.5" rx="1" fill={pin} />
  </>
);

const ART: Record<AvatarId, { from: string; to: string; ring: string; body: ReactNode }> = {
  "midnight-owl": {
    from: "#6a57c4",
    to: "#1a1240",
    ring: "#b9aef0",
    body: (
      <>
        <path d="m78 13 1.6 4.4L84 19l-4.4 1.6L78 25l-1.6-4.4L72 19l4.4-1.6ZM17 27l1.1 2.9L21 31l-2.9 1.1L17 35l-1.1-2.9L13 31l2.9-1.1Z" fill="#f3d98b" />
        <Uniform vest="#251b57" tie="#f3d98b" pin="#f3d98b" />
        <path d="M24 20c8 1 13 4 17 8h18c4-4 9-7 17-8-1 7-2 12-1 20 3 22-9 37-25 37S22 62 25 40c1-8 0-13-1-20Z" fill="#8d7bb8" />
        <path d="M50 77c-11 0-19-7-22-17 7 3 15 2 22-4 7 6 15 7 22 4-3 10-11 17-22 17Z" fill="#cfc4e8" />
        <path d="M41 28 50 42l9-14c-5-1-13-1-18 0Z" fill="#6c5a9c" />
        {[37, 63].map((x) => (
          <g key={x}>
            <circle cx={x} cy="44" r="13" fill="#efe9fb" />
            <circle cx={x} cy="44" r="8.6" fill="#f3b93f" />
            <circle cx={x} cy="44" r="5" fill={INK} />
            <circle cx={x + 1.8} cy="42" r="1.7" fill="#fff" />
          </g>
        ))}
        <path d="M50 47c3 2 5 5 5 7l-5 8-5-8c0-2 2-5 5-7Z" fill="#f09a2e" />
      </>
    ),
  },
  "royal-fox": {
    from: "#5a5140",
    to: "#121317",
    ring: "#e9c873",
    body: (
      <>
        <Uniform vest="#17181d" tie="#b3202c" pin="#e9c873" />
        <path d="M22 14c9 3 15 9 18 16h20c3-7 9-13 18-16 3 11 3 21 0 30-1 15-14 32-28 34-14-2-27-19-28-34-3-9-3-19 0-30Z" fill="#e2742b" />
        <path d="M26 21c5 3 8 7 10 12l-9 7c-2-6-2-13-1-19Zm48 0c-5 3-8 7-10 12l9 7c2-6 2-13 1-19Z" fill="#3a2320" />
        <path d="M22 44c9 1 17 6 22 14l6 5 6-5c5-8 13-13 22-14-1 15-14 32-28 34-14-2-27-19-28-34Z" fill="#fbf1e2" />
        <path d="M31 47c3-4 8-4 11 0-3 3-8 3-11 0Zm27 0c3-4 8-4 11 0-3 3-8 3-11 0Z" fill={INK} />
        <circle cx="37.6" cy="46" r="1" fill="#fff" />
        <circle cx="64.6" cy="46" r="1" fill="#fff" />
        <path d="M45 63c0-3 10-3 10 0 0 2-3 5-5 5s-5-3-5-5Z" fill={INK} />
        <path d="M50 68v3c-2 2-5 2-7 0m7 0c2 2 5 2 7 0" fill="none" stroke={INK} strokeWidth="1.6" strokeLinecap="round" />
        <path d="m38 20-3-12 8 5 7-8 7 8 8-5-3 12c-7-2-17-2-24 0Z" fill="#e9c873" stroke="#8a6a22" strokeWidth="1" strokeLinejoin="round" />
      </>
    ),
  },
};

/** The player's picture, drawn here so that it stays sharp at every size. Decorative: the rank beside it says who it is. */
export function Avatar({ id, className = "" }: { id: AvatarId; className?: string }) {
  const { from, to, ring, body } = ART[id];
  return (
    <svg viewBox="0 0 100 100" aria-hidden data-avatar={id} className={`shrink-0 overflow-hidden rounded-full ${className}`} style={{ background: `radial-gradient(circle at 50% 35%, ${from}, ${to})` }}>
      {body}
      <circle cx="50" cy="50" r="48.5" fill="none" stroke={ring} strokeWidth="3" />
    </svg>
  );
}
