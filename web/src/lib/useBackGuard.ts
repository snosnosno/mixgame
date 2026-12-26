import { useEffect, useEffectEvent } from "react";

const KEY = "backGuard";
/** Guards that are on now. */
const armed = { count: 0 };
const guarded = () => Boolean((window.history.state as Record<string, unknown> | null)?.[KEY]);

/**
 * While `on`, going back (the button, or a swipe from the edge of a phone) stays on the page and calls `onBack`.
 * One more history entry for the same page takes the step back; the swipe itself cannot be turned off by a page.
 */
export function useBackGuard(on: boolean, onBack: () => void) {
  const back = useEffectEvent(onBack);
  useEffect(() => {
    if (!on) return;
    const arm = () => {
      if (!guarded()) window.history.pushState({ [KEY]: true }, "");
    };
    const onPop = () => {
      if (guarded()) return;
      arm();
      back();
    };
    armed.count += 1;
    arm();
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
      armed.count -= 1;
      // The extra entry goes too, unless the page has moved on or is guarded again at once.
      setTimeout(() => {
        if (!armed.count && guarded()) window.history.back();
      });
    };
  }, [on]);
}
