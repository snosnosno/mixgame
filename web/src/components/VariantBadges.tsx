import type { VariantSpec } from "@/poker/variants/spec";

const FAMILY_ACCENT = { board: "bg-gold-400 text-felt-950", stud: "bg-stud text-white", draw: "bg-draw text-white" } as const;

/** Game tag, betting (NL/PL/FL) and HI/LO badges; text labels so colour is never the only cue. */
export function VariantBadges({ spec, size = "sm", short }: { spec: VariantSpec; size?: "sm" | "md"; /** Only the game tag, where the name is beside it. */ short?: boolean }) {
  const cls = `inline-flex items-center rounded-md px-1.5 font-extrabold tracking-wide ${size === "md" ? "py-0.5 text-xs" : "py-px text-[10px]"}`;
  const halves = spec.badugi ? `${spec.low === "27" ? "2-7" : "A-5"} / BADUGI` : spec.high && spec.low ? "HI / LO" : spec.high ? "HIGH" : "LOW";
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className={`${cls} ${FAMILY_ACCENT[spec.family]}`}>{spec.short}</span>
      {!short && <span className={`${cls} bg-white/10 text-white/85`}>{spec.betting}</span>}
      {!short && <span className={`${cls} ${spec.low ? "bg-low/15 text-low" : "bg-gold-400/15 text-gold-300"}`}>{halves}</span>}
    </span>
  );
}
