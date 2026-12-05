"use client";

import { useEffect, useState } from "react";

/** Card widths that fit the screen: the board row and a 2-column grid of hands (`handCards` per hand). */
export function useCardWidths(handCards = 4) {
  const [vw, setVw] = useState(390);
  useEffect(() => {
    const update = () => setVw(Math.min(window.innerWidth, 768));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const board = Math.floor(Math.min(72, (vw - 24 - 4 * 8) / 5));
  const tile = (vw - 24 - 12) / 2 - 20;
  const hand = Math.floor(Math.min(62, tile / (1 + (handCards - 1) * 0.7)));
  return { board, hand };
}
