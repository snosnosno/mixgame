"use client";

import { SkipReplay } from "./SceneTable";

/** While the betting plays out: the room of the answer, so that the table does not shrink when it comes. `pad`: the answer is a number. */
export const PadRoom = ({ onSkip, pad = true }: { onSkip: () => void; pad?: boolean }) => (
  <div className={`flex shrink-0 items-start justify-center pt-1 ${pad ? "h-[18.5rem] [@media(max-height:760px)]:h-[17.5rem] [@media(max-height:620px)]:h-[16rem]" : "h-[5.75rem]"} md:h-auto flat:h-auto!`}>
    <SkipReplay replaying onSkip={onSkip} />
  </div>
);
