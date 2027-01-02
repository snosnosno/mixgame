import { Fragment } from "react";
import { fill } from "@/i18n/fill";
import type { MessageKey } from "@/i18n/messages";
import { useI18n } from "@/i18n/useI18n";
import { prettyCard } from "@/poker/core/cards";
import { handTitle, type Lang } from "@/poker/eval/describe";
import { smallBlind } from "@/dealing/betting";
import { chipsOf } from "@/dealing/chipWork";
import { halfName, tied } from "@/dealing/cut";
import type { DealState } from "@/dealing/deal";
import { toRead } from "@/dealing/announce";
import { spoken } from "@/dealing/surprise";
import { DRAWING } from "@/dealing/draw";
import { inMiddle } from "@/dealing/handSpots";
import { faceUp, isStud } from "@/dealing/stud";
import type { NLActionKind } from "@/poker/betting/noLimit";
import { highTitle, lowPile, rulesOf, secondPile, sideOf } from "@/dealing/showdown";
import { wins } from "@/dealing/winners";
import { PREP } from "@/dealing/shuffle";

type T = (key: MessageKey) => string;
const money = (n: number) => n.toLocaleString("en-US");

/** Bets that are named with what the player has in front of them now. */
const BETS: Partial<Record<NLActionKind, MessageKey>> = { check: "nlCheck", bet: "nlBet", raise: "nlRaise", bringIn: "dealBringIn", complete: "dealComplete" };

/** The same without the amount, which the dealer reads from the chips. */
const BARE: Partial<Record<NLActionKind, MessageKey>> = { check: "nlCheck", bet: "dealBare_bet", raise: "dealBare_raise", bringIn: "dealBare_bringIn", complete: "dealBare_complete", call: "nlCall", allIn: "dealBare_allIn" };
export const bareAction = (kind: NLActionKind): MessageKey => BARE[kind] ?? "dealBare_raise";

/** Chips said one kind after the other, not added up: for those who cannot see them. */
export const chipsAloud = (amount: number, allIn: boolean, t: T) => fill(t("dealChipsSr"), { list: chipsOf(amount, allIn).map(({ value, count }) => `${money(value)} × ${count}`).join(", ") });

/** Draw games: how many cards the seat changes, until it acts on the next round. */
function drawing(s: DealState, seat: number, t: T): string {
  const n = s.draw?.asked[seat] ?? null;
  return n === null || cardsOver(s) ? "" : n === 0 ? t("drawPat") : fill(t("dsDraws"), { n });
}
/** The hands are being shown or paid. */
const cardsOver = (s: DealState) => s.shown.some(Boolean) || s.won.length > 0;

/** What the seat last did on this round; a fold and an all-in stay for the whole hand. `bare`: without how much. */
function doing(s: DealState, seat: number, t: T, bare: boolean): string {
  const won = s.won.reduce((n, w) => n + (w.seat === seat ? w.amount : 0), 0);
  if (won > 0) return `+${money(won)}`;
  const { folded, allIn, committed } = s.table.seats[seat];
  if (folded) return t("nlFold");
  if ((s.shown[seat] || s.laidOpen) && !allIn) return "";
  const asked = drawing(s, seat, t);
  // The bets of the last round are in: only the draw counts now.
  if (s.draw && s.draw.round > 0 && (DRAWING.includes(s.step) || s.prep < PREP.length)) return [...(allIn ? [fill(t("dealAllIn"), { to: "" }).trim()] : []), ...(asked ? [asked] : [])].join(" · ");
  if (allIn && bare) return t("dealBare_allIn");
  if (allIn) return fill(t("dealAllIn"), { to: committed > 0 && !(s.step === "count" && s.street.at(-1)!.seat === seat) ? money(committed) : "" }).trim();
  if (s.step === "potSize" && s.turn === seat) return t("dealPotBet");
  // The bets are in: what was bet to get there is over.
  if (!s.draw && ["tap", "burn", "flop", "flip", "spread", "turn", "river", "place", "cards"].includes(s.step)) return "";
  const last = s.street.findLast((a) => a.seat === seat);
  if (last && bare) return t(bareAction(last.kind));
  if (last) return last.kind === "call" ? `${t("nlCall")} ${money(committed)}` : fill(t(BETS[last.kind] ?? "nlRaise"), { to: money(committed) });
  if (asked) return asked;
  if (s.front[seat] === 0) return "";
  if (bare) return t(isStud(s.spec) || s.bigAnte ? "dealBare_ante" : seat === smallBlind(s.players, s.button) ? "dealBare_small" : "dealBare_big");
  if (isStud(s.spec) || s.bigAnte) return fill(t("dealAnte"), { to: money(s.front[seat]) });
  return fill(t(seat === smallBlind(s.players, s.button) ? "dealSmall" : "dealBig"), { to: money(s.front[seat]) });
}

/** Called as a function: the scene moves the direct children of its label box. `bare`: no amounts, they are for the dealer to read from the chips. */
export function TableLabels({ s, t, lang, bare }: { s: DealState; t: T; lang: Lang; bare: boolean }) {
  const box = "absolute left-0 top-0 flex flex-col items-center whitespace-nowrap rounded-lg px-2 py-0.5 text-[13px] font-bold leading-tight tabular lg:text-[15px]";
  const shuffling = s.prep < PREP.length;
  const won = wins(s);
  const rules = rulesOf(s.spec);
  /** What a seat has won with so far: the high hand, the low, or both; on two boards, what won on each. */
  const wonWith = (seat: number) => {
    const mine = won.filter((w) => w.seat === seat).flatMap((w) => [w, ...(w.second ? [w.second] : [])]);
    const highs = mine.flatMap(({ hand }) => (hand ? [highTitle(s.spec, hand, lang)] : []));
    const lows = mine.flatMap(({ low }) => (low ? [handTitle(rules.low!, low, lang)] : []));
    // Every side pot is won with the same hand: named once.
    return [...new Set([...highs, ...lows])].join(" · ");
  };
  const read = toRead(s);
  const early = spoken(s);
  const chipsOut = (seat: number) => (read?.seat === seat ? read.to : s.front[seat]);
  const [low, second] = [lowPile(s), secondPile(s)];
  const now = s.payouts.at(-1)?.pot;
  /** Cut: what is left in its place is the high half or the top board's part. */
  const cut = (pot: number): MessageKey | null => {
    if (pot !== now || (s.step === "halve" && s.boardOn === null)) return null;
    const { half, board } = sideOf(s, pot, "pot");
    if (half && s.step !== "halve") return halfName(s.spec, "high");
    return board ? (board === 1 ? "dealTop" : "dealBottom") : null;
  };
  /** What lies beside a pot. */
  const beside = (pot: number) => (pot === now ? low + second : 0);
  const shares = tied(s);
  const cleared = s.step === "sweep" || s.step === "redo" || s.step === "button" || s.step === "done";
  return [
    // Closer up for a shuffle in the middle of the hand, the seats lie under the prompt and the buttons.
    ...(shuffling && s.draw && s.draw.round > 0 ? [] : s.stacks).map((_, seat) => {
      // Never what is asked for right now.
      const mine = bare || read?.seat === seat;
      const text = early?.seat === seat ? `“${t(early.said === "check" ? "nlCheck" : "nlCall")}!”` : doing(s, seat, t, mine);
      // Close to one bet, the others are out of sight: their names would only pile up at the edge.
      const away = read !== null && read.seat !== seat;
      // Named only when the pot is with its winner: before, the dealer reads the hands.
      const open = inMiddle(s, seat) && !cleared;
      // Whatever lies face up at a seat can be read out.
      const up = cleared ? [] : s.hands[seat].filter((_, k) => faceUp(s, seat, k));
      const hand = wonWith(seat);
      return (
        <div key={`seat${seat}`} data-at={`${open ? "hand" : "seat"}:${seat}`} className={`${box} ${away ? "opacity-0" : ""} ${open || (isStud(s.spec) && !hand) ? "!flex-row gap-1.5" : ""} bg-black/65 after:absolute after:left-1/2 after:top-full after:h-[var(--stem,0px)] after:w-px after:bg-white/45 ${s.table.seats[seat].folded ? "text-white/65" : "text-white"}`}>
          <span>{fill(t("dealSeat"), { n: seat + 1 })}</span>
          {up.length > 0 && <span className="sr-only">{up.map(prettyCard).join(" ")}</span>}
          {text && <span className="text-gold-300">{text}</span>}
          {mine && chipsOut(seat) > 0 && <span className="sr-only">{chipsAloud(chipsOut(seat), s.table.seats[seat].allIn, t)}</span>}
          {hand && <span className={`text-gold-300 ${open ? "" : "max-w-44 whitespace-normal break-keep text-center text-balance"}`}>{hand}</span>}
        </div>
      );
    }),
    // Named from the first card on; the shuffle needs that part of the cloth.
    ...(shuffling || read ? [] : [s.pots[0] ?? 0, ...s.pots.slice(1)]).flatMap((amount, k) =>
      (amount === 0 && k > 0) || (cut(k) && amount === beside(k)) || (shares && k === now)
        ? []
        : [
            <div key={`pot${k}`} data-at={`pot:${k}`} className={`${box} !flex-row gap-1 bg-black/65 text-white`}>
              <span>{cut(k) ? `${k === 0 ? "" : `${k} `}${t(cut(k)!)}` : k === 0 ? t("dealPot") : k}</span>
              {/* Side by side the amounts would cover the chips: they are listed in the corner (PotList). */}
              {!bare && amount > 0 && s.pots.length === 1 && <span className="text-gold-300">{money(amount - beside(k))}</span>}
            </div>,
          ],
    ),
    ...([["low", halfName(s.spec, "low"), low], ["second", "dealBottom", second]] as const).flatMap(([at, name, amount]) =>
      amount === 0
        ? []
        : [
            <div key={at} data-at={`${at}:0`} className={`${box} !flex-row gap-1 bg-black/65 text-white`}>
              <span>{t(name)}</span>
              {!bare && s.pots.length === 1 && <span className="text-gold-300">{money(amount)}</span>}
            </div>,
          ],
    ),
    ...(shares?.left ?? []).map(({ seat, amount }) => (
      <div key={`share${seat}`} data-at={`share:${seat}`} className={`${box} bg-black/65 text-white`}>
        <span>{fill(t("dealSeat"), { n: seat + 1 })}</span>
        {!bare && <span className="text-gold-300">{money(amount)}</span>}
      </div>
    )),
    ...(shuffling || read
      ? []
      : [
          <div key="muck" data-at="muck" className={`${box} bg-black/65 text-white`}>
            {t("dealMuck")}
          </div>,
          // Where the discards of this draw go, from the first new card on.
          ...(s.draw && ["cards", "discard", "merge"].includes(s.step)
            ? [
                <div key="apart" data-at="apart" className={`${box} bg-black/65 text-white`}>
                  {t("dealDiscards")}
                </div>,
              ]
            : []),
        ]),
  ];
}

/** What is in the pot and in each side pot, once there is more than one. */
export function PotList({ s }: { s: DealState }) {
  const { t } = useI18n();
  if (s.pots.length < 2 || s.pots.every((p) => p === 0)) return null;
  return (
    <dl data-over className="pointer-events-none absolute bottom-[4.25rem] left-3 grid grid-cols-[auto_auto] gap-x-2 rounded-lg bg-black/65 px-2 py-1 text-[13px] font-bold leading-tight tabular text-white flat:bottom-2">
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
