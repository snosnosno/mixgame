"use client";

import { useState } from "react";
import type { Transfer } from "@/credits/client";
import { useI18n } from "@/i18n/useI18n";
import { won } from "./Credits";

/** Where to send a bank transfer, how much and under which name. On the pay sheet and in the store until the money is in. */
export function TransferDetails({ transfer, dark = false }: { transfer: Transfer; dark?: boolean }) {
  const { lang, t } = useI18n();
  const [copied, setCopied] = useState(false);
  const { bank, number, holder } = transfer.bank;
  const until = new Date(transfer.until).toLocaleString(lang === "ko" ? "ko-KR" : "en-US", { month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
  const quiet = dark ? "text-white/75" : "text-felt-950/75";
  return (
    <div className="flex flex-col gap-3 break-keep">
      <dl className="grid grid-cols-[auto_1fr] items-center gap-x-4 gap-y-1.5 text-base">
        <dt className={`text-sm ${quiet}`}>{t("transferAccount")}</dt>
        <dd className="flex flex-wrap items-center gap-x-2">
          <b className="tabular">
            {bank} {number}
          </b>
          <button
            type="button"
            className="inline-flex min-h-11 items-center px-1 text-sm font-bold underline underline-offset-4"
            onClick={() => void navigator.clipboard?.writeText(number).then(() => setCopied(true), () => undefined)}
          >
            {t(copied ? "storeRecoveryCopied" : "storeRecoveryCopy")}
          </button>
        </dd>
        <dt className={`text-sm ${quiet}`}>{t("transferHolder")}</dt>
        <dd className="font-bold">{holder}</dd>
        <dt className={`text-sm ${quiet}`}>{t("transferAmount")}</dt>
        <dd className="tabular font-bold">{won(transfer.amount, lang)}</dd>
        <dt className={`text-sm ${quiet}`}>{t("transferName")}</dt>
        <dd className="font-bold">{transfer.payer}</dd>
        <dt className={`text-sm ${quiet}`}>{t("transferUntil")}</dt>
        <dd className="tabular font-bold">{until}</dd>
        <dt className={`text-sm ${quiet}`}>{t("orderNo")}</dt>
        <dd>
          <code className="break-all font-mono text-sm">{transfer.orderId}</code>
        </dd>
      </dl>
      <p className="text-sm leading-snug">{t("transferNext")}</p>
      <p className={`text-xs leading-snug ${quiet}`}>{t("transferReceipt")}</p>
    </div>
  );
}
