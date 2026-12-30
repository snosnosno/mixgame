"use client";

import { useEffect, useState } from "react";

/**
 * Cards in front of a seat on a betting table: small on a phone, larger from the sm breakpoint (640px).
 */
export function useSeatCardWidth() {
  const [wide, setWide] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 640px)");
    const update = () => setWide(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);
  return wide ? 24 : 17;
}
