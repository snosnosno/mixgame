import { fill } from "@/i18n/fill";
import type { MessageKey } from "@/i18n/messages";
import { isRed, prettyCard } from "@/poker/core/cards";
import { smallBlind } from "@/dealing/betting";
import type { DealState } from "@/dealing/deal";

type T = (key: MessageKey) => string;
const money = (n: number) => n.toLocaleString("en-US");

/** What the seat last did on this round; a fold and an all-in stay for the whole hand. */
function doing(s: DealState, seat: number, t: T): string {
  const won = s.won.reduce((n, w) => n + (w.seat === seat ? w.amount : 0), 0);
  if (won > 0) return `+${money(won)}`;
  const { folded, allIn, committed } = s.table.seats[seat];
  if (folded) return t("nlFold");
  if (allIn) return fill(t("dealAllIn"), { to: committed > 0 ? money(committed) : "" }).trim();
  const last = s.street.findLast((a) => a.seat === seat);
  if (last) return last.kind === "call" ? `${t("nlCall")} ${money(committed)}` : fill(t(last.kind === "check" ? "nlCheck" : last.kind === "bet" ? "nlBet" : "nlRaise"), { to: money(committed) });
  if (s.front[seat] === 0) return "";
  return fill(t(seat === smallBlind(s.players, s.button) ? "dealSmall" : "dealBig"), { to: money(s.front[seat]) });
}

/** Called as a function: the scene moves the direct children of its label box. */
export function TableLabels({ s, t }: { s: DealState; t: T }) {
  const box = "absolute left-0 top-0 flex flex-col items-center whitespace-nowrap rounded-lg px-2 py-0.5 text-[13px] font-bold leading-tight tabular";
  const cleared = s.step === "sweep" || s.step === "button" || s.step === "done";
  return [
    ...s.stacks.map((_, seat) => {
      const text = doing(s, seat, t);
      return (
        <div key={`seat${seat}`} data-at={`seat:${seat}`} className={`${box} bg-black/65 ${s.table.seats[seat].folded ? "text-white/65" : "text-white"}`}>
          <span>{fill(t("dealSeat"), { n: seat + 1 })}</span>
          {s.shown[seat] && !cleared && (
            <span className="flex gap-1 text-[15px]">
              {s.hands[seat].map((c) => (
                <span key={c} className={isRed(c) ? "text-[#ff9a8f]" : ""}>
                  {prettyCard(c)}
                </span>
              ))}
            </span>
          )}
          {text && <span className="text-gold-300">{text}</span>}
        </div>
      );
    }),
    ...s.pots.flatMap((amount, k) =>
      amount === 0
        ? []
        : [
            <div key={`pot${k}`} data-at={`pot:${k}`} className={`${box} bg-black/65 text-white`}>
              <span>{fill(t(k === 0 ? "dealPot" : "dealSide"), { n: k })}</span>
              <span className="text-gold-300">{money(amount)}</span>
            </div>,
          ],
    ),
  ];
}
