"use client";

import { useEffect, useState } from "react";

/**
 * Card widths that fit the screen: the board row and a grid of hands (`handCards` per hand, `columns` across).
 * side: pixels of the tile taken by something beside the cards.
 * units: how many card widths one hand takes, when it is not the usual 0.3 overlap.
 */
export function useCardWidths(handCards = 4, columns = 2, units?: number, side = 0) {
  const [vw, setVw] = useState(390);
  useEffect(() => {
    const update = () => setVw(Math.min(window.innerWidth, 768));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const board = Math.floor(Math.min(72, (vw - 24 - 4 * 8) / 5));
  const tile = (vw - 24 - 12 * (columns - 1)) / columns - 20 - side;
  const hand = Math.floor(Math.min(62, tile / (units ?? 1 + (handCards - 1) * 0.7)));
  return { board, hand };
}

/**
 * Cards in front of a seat on a betting table: small on a phone, larger from the sm breakpoint
 * (640px), larger still on a `large` BetTable.
 */
export function useSeatCardWidth(large = false) {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return wide ? (large ? 28 : 24) : 17;
}
