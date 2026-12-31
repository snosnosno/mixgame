"use client";

import Link from "next/link";
import { useI18n } from "@/i18n/useI18n";
import { PageShell } from "./Shell";

export function NotFound() {
  const { t } = useI18n();
  return (
    <PageShell title={t("appTitle")} titleTag="p">
      <div className="panel mx-auto mt-2 flex w-full max-w-md flex-col gap-4 p-5 text-center">
        <h1 className="text-2xl font-black">{t("notFoundTitle")}</h1>
        <p className="break-keep text-white/75">{t("notFoundText")}</p>
        <Link href="/" className="btn-primary">
          {t("notFoundHome")}
        </Link>
      </div>
    </PageShell>
  );
}
