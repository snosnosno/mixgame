"use client";

import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { PageShell } from "./Shell";

/** The page of a drill that moved to another game or into another drill: it says so, then forwards. Old addresses of whole pages are in public/_redirects. */
export function Moved({ to, body, query = true }: { to: string; body: MessageKey; query?: boolean }) {
  const { t } = useI18n();
  const router = useRouter();
  useEffect(() => {
    const id = setTimeout(() => router.replace(to + (query ? window.location.search : "")), 1500);
    return () => clearTimeout(id);
  }, [router, to, query]);
  return (
    <PageShell title={t("movedTitle")}>
      <div className="panel mx-auto mt-6 flex w-full max-w-sm flex-col items-center gap-4 px-6 py-7 text-center">
        <p className="text-[15px] leading-relaxed text-white/80">{t(body)}</p>
        <Link href={to} className="btn-primary min-w-40">
          {t("goNow")}
        </Link>
      </div>
    </PageShell>
  );
}
