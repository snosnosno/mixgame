"use client";

import Link from "next/link";
import type { ComponentProps } from "react";
import { askStart } from "@/lib/startNow";

/** A link to a practice that starts as soon as its page opens. In a new tab it opens the setup instead. */
export function StartLink({ href, ...rest }: Omit<ComponentProps<typeof Link>, "href" | "onClick"> & { href: string }) {
  return (
    <Link
      href={href}
      onClick={(e) => {
        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) askStart(href);
      }}
      {...rest}
    />
  );
}
