"use client";

import { useI18n } from "@/i18n/useI18n";
import { IconPlay } from "./Icons";

/** A round that was left before its end. It is paid for: it goes on where it was. */
export function ResumeCard({ what, note, busy, onResume }: { what: string; /** In place of the one about what was paid. */ note?: string; busy: boolean; onResume: () => void }) {
  const { t } = useI18n();
  return (
    <section aria-label={t("dealSaved")} className="panel mx-auto mb-4 flex w-full max-w-md flex-col items-center gap-2 p-4 text-center">
      <p className="font-bold">
        {t("dealSaved")}: {what}
      </p>
      <button type="button" className="btn-primary w-full" disabled={busy} onClick={onResume}>
        <IconPlay className="h-4 w-4" /> {t("dealResume")}
      </button>
      <p className="break-keep text-sm text-white/75">{note ?? t("dealSavedNote")}</p>
    </section>
  );
}
