import type { ReactNode } from "react";

/** The verdict comes in the place of the question, so that the table under them stays as it is. */
export function InPlace({ done, ask, verdict }: { done: boolean; ask: ReactNode; verdict: ReactNode }) {
  return (
    <div className="grid [&>*]:[grid-area:1/1]">
      <div className={done ? "invisible" : undefined}>{ask}</div>
      {done && <div className="mb-3 grid [&_[data-verdict]]:content-center [&_[data-verdict]]:py-1.5 flat:[&_[data-verdict]]:flex flat:[&_[data-verdict]]:items-baseline flat:[&_[data-verdict]]:justify-center flat:[&_[data-verdict]]:gap-3 flat:[&_[data-verdict]]:py-0.5 flat:[&_span.block]:mr-3 flat:[&_span.block]:inline [@media(max-height:760px)]:mb-2 flat:mb-1!">{verdict}</div>}
    </div>
  );
}
