import { useLayoutEffect, useRef, type ReactNode } from "react";

/** The room the bar with "next question" takes after a miss (px): `DockRoom`. */
const BAR = 84;

/**
 * The 3D table and what answers the question: the table over the pinned pad on a phone, beside it on a wide screen.
 * A tablet held upright has the height for both: side by side the table would be a narrow strip there.
 * Once answered, the verdict takes the room of the pad, so that the table stays as it is.
 */
export function Beside({ table, done = false, children }: { table: ReactNode; done?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const pad = useRef(0);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || done) return;
    // On a phone the box itself has no size, for the pad sticks to the bottom of the page.
    const parts = [...el.children].filter((c): c is HTMLElement => c instanceof HTMLElement && !c.ariaHidden);
    const see = new ResizeObserver(() => (pad.current = parts.reduce((sum, c) => sum + c.offsetHeight, 0)));
    for (const c of parts) see.observe(c);
    return () => see.disconnect();
  });
  useLayoutEffect(() => {
    if (box.current) box.current.style.minHeight = done && pad.current > 0 ? `${pad.current - BAR}px` : "";
  }, [done]);
  return (
    <div className="flex flex-1 flex-col md:grid md:flex-none md:grid-cols-[minmax(0,1.5fr)_minmax(20rem,1fr)] md:items-end md:gap-5 md:portrait:grid-cols-1 flat:grid! flat:grid-cols-2 flat:items-start flat:gap-3">
      <div className="flex min-h-36 flex-[1000] flex-col md:h-[calc(100dvh-18rem)] md:max-h-[42rem] md:min-h-80 md:portrait:h-[calc(100dvh-36rem)] flat:h-[calc(100dvh-8.6rem)]! flat:min-h-40!">{table}</div>
      <div ref={box} className={`md:portrait:mx-auto md:portrait:w-full md:portrait:max-w-xl ${done ? "flex shrink-0 flex-col justify-center" : "max-md:contents flat:block!"}`}>{children}</div>
    </div>
  );
}
