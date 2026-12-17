"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { auth, authEnabled } from "@/auth/supabase";
import { PageShell } from "../Shell";

/** /account/reset/: where Supabase's reset email sends the player (ADR-0008). Sets a new password. */
export function ResetPassword() {
  const { t } = useI18n();
  const [state, setState] = useState<"checking" | "ready" | "invalid" | "done">(() => (authEnabled() ? "checking" : "invalid"));
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!authEnabled()) return;
    let here = true;
    // The client reads the session from the link on start; the token then leaves the address bar.
    void auth()
      .then((c) => c.getSession())
      .then(({ data }) => {
        window.history.replaceState(null, "", window.location.pathname);
        if (here) setState(data.session ? "ready" : "invalid");
      })
      .catch(() => here && setState("invalid"));
    return () => {
      here = false;
    };
  }, []);

  const save = async () => {
    setBusy(true);
    setMessage("");
    const { error } = await (await auth()).updateUser({ password });
    if (error) setMessage(error.code === "weak_password" || error.code === "same_password" ? t("account_weakPassword") : t("creditError_generic"));
    else setState("done");
    setBusy(false);
  };

  return (
    <PageShell title={t("account_resetTitle")} backHref="/store/">
      <div className="panel flex flex-col gap-3 p-4">
        {state === "checking" && <p className="text-sm text-white/70">…</p>}
        {state === "invalid" && <p className="text-sm">{t("account_resetInvalid")}</p>}
        {state === "done" && <p className="text-sm font-bold text-win">{t("account_resetDone")}</p>}
        {state === "ready" && (
          <form
            className="flex flex-col gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (password.length >= 8 && !busy) void save();
            }}
          >
            <label className="flex flex-col gap-1 text-xs text-white/70">
              {t("account_resetNew")}
              <input
                className="h-11 w-full rounded-lg border border-white/15 bg-black/30 px-3 text-sm"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                minLength={8}
                maxLength={72}
                required
              />
            </label>
            <button type="submit" className="btn-primary h-11 py-0 text-sm" disabled={password.length < 8 || busy}>
              {t("account_resetSave")}
            </button>
            {message && (
              <p role="status" className="text-sm font-bold text-gold-200">
                {message}
              </p>
            )}
          </form>
        )}
        {state !== "checking" && state !== "ready" && (
          <Link href="/store/" className="btn-ghost h-11 py-0 text-center text-sm leading-[2.75rem]">
            {t("account_backToStore")}
          </Link>
        )}
      </div>
    </PageShell>
  );
}
