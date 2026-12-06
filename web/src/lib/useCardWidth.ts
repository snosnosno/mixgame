"use client";

import { useEffect, useState } from "react";

/**
 * Card widths that fit the screen: the board row and a grid of hands (`handCards` per hand, `columns` across).
 * units: how many card widths one hand takes, when it is not the usual 0.3 overlap.
 */
export function useCardWidths(handCards = 4, columns = 2, units?: number) {
  const [vw, setVw] = useState(390);
  useEffect(() => {
    const update = () => setVw(Math.min(window.innerWidth, 768));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const board = Math.floor(Math.min(72, (vw - 24 - 4 * 8) / 5));
  const tile = (vw - 24 - 12 * (columns - 1)) / columns - 20;
  const hand = Math.floor(Math.min(62, tile / (units ?? 1 + (handCards - 1) * 0.7)));
  return { board, hand };
}
