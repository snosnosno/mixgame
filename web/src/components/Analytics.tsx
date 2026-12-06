"use client";

import { usePathname } from "next/navigation";
import Script from "next/script";
import { useEffect, useRef } from "react";
import { GOATCOUNTER_CODE, trackPageView } from "@/lib/analytics";

/** GoatCounter when NEXT_PUBLIC_GOATCOUNTER is set at build time; renders nothing otherwise. */
export function Analytics() {
  const pathname = usePathname();
  const first = useRef(true);
  useEffect(() => {
    // count.js counts the page it loads on; later client-side navigations are counted here.
    if (first.current) first.current = false;
    else trackPageView(pathname);
  }, [pathname]);
  if (!GOATCOUNTER_CODE) return null;
  return <Script data-goatcounter={`https://${GOATCOUNTER_CODE}.goatcounter.com/count`} src="https://gc.zgo.at/count.js" strategy="afterInteractive" />;
}
