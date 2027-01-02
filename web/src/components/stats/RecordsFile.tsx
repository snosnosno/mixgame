"use client";

import { useRef, useState, type ChangeEvent } from "react";
import { useI18n } from "@/i18n/useI18n";
import type { MessageKey } from "@/i18n/messages";
import { saveFile } from "@/lib/saveFile";
import { BACKUP_MAX_BYTES, backupFileName, isEmptyBackup, mergeBackup, packBackup, readBackup } from "@/stores/backup";
import { useNotes } from "@/stores/notes";
import { useSettings } from "@/stores/settings";
import { Fold } from "../Fold";

const here = () => {
  const { records, daily, exams } = useSettings.getState();
  return { records, daily: daily ?? {}, exams: exams ?? [], notes: useNotes.getState().notes };
};

const localDate = (d: Date) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");

/** Saves the practice records as a file and loads one back, for a new phone or a cleared browser. */
export function RecordsFile() {
  const { t } = useI18n();
  const input = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<MessageKey | null>(null);

  const save = async () => {
    setNote(null);
    const now = new Date();
    if (isEmptyBackup(here())) return setNote("recordsFileEmpty");
    try {
      const how = await saveFile(new File([packBackup(here(), now)], backupFileName(localDate(now)), { type: "text/plain" }));
      if (how !== "closed") setNote("recordsFileSaved");
    } catch {
      setNote("recordsFileFailed");
    }
  };

  const load = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ""; // the same file can be picked again
    if (!file) return;
    setNote(null);
    const backup = file.size > BACKUP_MAX_BYTES ? null : await file.text().then(readBackup, () => null);
    if (!backup) return setNote("recordsFileBad");
    const { records, daily, exams, notes } = mergeBackup(here(), backup);
    useSettings.setState({ records, daily, exams });
    useNotes.setState({ notes });
    setNote("recordsFileLoaded");
  };

  return (
    <Fold title={t("recordsFile")}>
      <p className="break-keep text-sm text-white/75">{t("recordsFileText")}</p>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" className="btn-ghost w-full" onClick={() => void save()}>
          {t("recordsFileSave")}
        </button>
        <button type="button" className="btn-ghost w-full" onClick={() => input.current?.click()}>
          {t("recordsFileLoad")}
        </button>
      </div>
      <input ref={input} type="file" accept=".txt,.json,text/plain,application/json" onChange={(e) => void load(e)} aria-label={t("recordsFileLoad")} tabIndex={-1} className="hidden" />
      <p role="status" className={note ? "break-keep text-sm text-gold-300" : "sr-only"}>
        {note && t(note)}
      </p>
    </Fold>
  );
}
