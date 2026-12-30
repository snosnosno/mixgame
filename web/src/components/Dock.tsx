import type { ReactNode, Ref } from "react";

/**
 * The buttons that answer the question, always at the bottom of the screen (the thumb zone): the spacer
 * pushes them down when the page is short, sticky keeps them there when it is long. Place it straight in a
 * play area (PLAY_AREA) or `Beside`, never in a box of its own size: sticky cannot leave its parent.
 * tall: a keypad, too high to pin on a phone held sideways.
 */
export function Dock({ children, tall, className = "", ref }: { children: ReactNode; tall?: boolean; className?: string; ref?: Ref<HTMLDivElement> }) {
  return (
    <>
      <div aria-hidden className="min-h-3 flex-1 [@media(max-height:760px)]:min-h-2" />
      <div
        ref={ref}
        data-dock
        className={`sticky bottom-0 z-30 -mx-3 shrink-0 border-t border-white/[0.08] bg-felt-950/90 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5 backdrop-blur-xl sm:bottom-4 sm:mx-0 sm:rounded-2xl sm:border ${tall ? "flat:static" : ""} ${className}`}
      >
        {children}
      </div>
    </>
  );
}

/** Answered, or nothing to press: the room of the buttons, which "next question" takes after a miss, so that the table stays as it is. */
export const DockRoom = () => <div data-dock-room className="h-[5.25rem] shrink-0" />;

/** Wraps a question so its Dock can reach the bottom of the page. */
export const PLAY_AREA = "flex flex-1 flex-col";
