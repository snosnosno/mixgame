import { Fragment } from "react";
import { fill } from "@/i18n/fill";
import type { MessageKey } from "@/i18n/messages";
import { useI18n } from "@/i18n/useI18n";
import { isRed, prettyCard } from "@/poker/core/cards";
import { highName, type Lang } from "@/poker/eval/describe";
import { smallBlind } from "@/dealing/betting";
import type { DealState } from "@/dealing/deal";
import { handOf } from "@/dealing/winners";
import { PREP } from "@/dealing/shuffle";

type T = (key: MessageKey) => string;
const money = (n: number) => n.toLocaleString("en-US");

/** What the seat last did on this round; a fold and an all-in stay for the whole hand. */
function doing(s: DealState, seat: number, t: T): string {
  const won = s.won.reduce((n, w) => n + (w.seat === seat ? w.amount : 0), 0);
  if (won > 0) return `+${money(won)}`;
  const { folded, allIn, committed } = s.table.seats[seat];
  if (folded) return t("nlFold");
  if (allIn) return fill(t("dealAllIn"), { to: committed > 0 && !(s.step === "count" && s.street.at(-1)!.seat === seat) ? money(committed) : "" }).trim();
  if (s.step === "potSize" && s.turn === seat) return t("dealPotBet");
  const last = s.street.findLast((a) => a.seat === seat);
  if (last) return last.kind === "call" ? `${t("nlCall")} ${money(committed)}` : fill(t(last.kind === "check" ? "nlCheck" : last.kind === "bet" ? "nlBet" : "nlRaise"), { to: money(committed) });
  if (s.front[seat] === 0) return "";
  return fill(t(seat === smallBlind(s.players, s.button) ? "dealSmall" : "dealBig"), { to: money(s.front[seat]) });
}

/** Called as a function: the scene moves the direct children of its label box. */
export function TableLabels({ s, t, lang }: { s: DealState; t: T; lang: Lang }) {
  const box = "absolute left-0 top-0 flex flex-col items-center whitespace-nowrap rounded-lg px-2 py-0.5 text-[13px] font-bold leading-tight tabular";
  const shuffling = s.prep < PREP.length;
  const cleared = s.step === "sweep" || s.step === "button" || s.step === "done";
  return [
    ...s.stacks.map((_, seat) => {
      const text = doing(s, seat, t);
      // Named only when the pot is with its winner: before, the dealer reads the hands.
      const hand = s.won.some((w) => w.seat === seat) ? handOf(s, seat) : null;
      return (
        <div key={`seat${seat}`} data-at={`seat:${seat}`} className={`${box} bg-black/65 ${s.table.seats[seat].folded ? "text-white/65" : "text-white"}`}>
          <span>{fill(t("dealSeat"), { n: seat + 1 })}</span>
          {/* More than two would not fit: those are read in "see hands". */}
          {s.shown[seat] && !cleared && s.spec.holeCards === 2 && (
            <span className="flex gap-1 text-[15px]">
              {s.hands[seat].map((c) => (
                <span key={c} className={isRed(c) ? "text-[#ff9a8f]" : ""}>
                  {prettyCard(c)}
                </span>
              ))}
            </span>
          )}
          {text && <span className="text-gold-300">{text}</span>}
          {hand && <span className="text-gold-300">{highName(hand, lang)}</span>}
        </div>
      );
    }),
    // Named from the first card on; the shuffle needs that part of the cloth.
    ...(shuffling ? [] : [s.pots[0] ?? 0, ...s.pots.slice(1)]).flatMap((amount, k) =>
      amount === 0 && k > 0
        ? []
        : [
            <div key={`pot${k}`} data-at={`pot:${k}`} className={`${box} !flex-row gap-1 bg-black/65 text-white`}>
              <span>{k === 0 ? t("dealPot") : k}</span>
              {/* Side by side the amounts would cover the chips: they are listed in the corner (PotList). */}
              {amount > 0 && s.pots.length === 1 && <span className="text-gold-300">{money(amount)}</span>}
            </div>,
          ],
    ),
    ...(shuffling
      ? []
      : [
          <div key="muck" data-at="muck" className={`${box} bg-black/65 text-white`}>
            {t("dealMuck")}
          </div>,
        ]),
  ];
}

/** What is in the pot and in each side pot, once there is more than one. */
export function PotList({ s }: { s: DealState }) {
  const { t } = useI18n();
  if (s.pots.length < 2 || s.pots.every((p) => p === 0)) return null;
  return (
    <dl className="pointer-events-none absolute bottom-[4.25rem] left-3 grid grid-cols-[auto_auto] gap-x-2 rounded-lg bg-black/65 px-2 py-1 text-[13px] font-bold leading-tight tabular text-white flat:bottom-2">
      {s.pots.map((amount, k) =>
        amount === 0 ? null : (
          <Fragment key={k}>
            <dt>{fill(t(k === 0 ? "dealPot" : "dealSide"), { n: k })}</dt>
            <dd className="text-right text-gold-300">{money(amount)}</dd>
          </Fragment>
        ),
      )}
    </dl>
  );
}
