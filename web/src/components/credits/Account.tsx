"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { track } from "@/lib/analytics";
import { auth, authEnabled, returnUrl } from "@/auth/supabase";
import { EARN, SKINS } from "@/credits/catalog";
import { replay, skinUntil } from "@/credits/ledger";
import { useCredits, useSignupBonus } from "@/stores/credits";
import { remoteMode } from "@/credits/client";
import { useCreditError } from "./Credits";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD = 8;
const input = "h-11 w-full rounded-lg border border-white/15 bg-black/30 px-3 text-base";

/** Withdrawing, asked once more. What was bought and is left has to be given up knowingly; the server checks it again. */
function Withdraw({ onDone }: { onDone: () => void }) {
  const { t } = useI18n();
  const withdraw = useCredits((s) => s.withdraw);
  const entries = useCredits((s) => s.entries);
  const errorText = useCreditError();
  const [open, setOpen] = useState(false);
  const [giveUp, setGiveUp] = useState(false);
  const [refused, setRefused] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  // Opened here: the button that had the focus is gone.
  const [box, setBox] = useState<HTMLDivElement | null>(null);
  useEffect(() => box?.focus(), [box]);
  if (!open)
    return (
      <button type="button" className="min-h-11 self-start text-xs text-white/60 underline underline-offset-4" onClick={() => setOpen(true)}>
        {t("account_withdraw")}
      </button>
    );
  const at = new Date().toISOString();
  const { paid, passUntil } = replay(entries);
  const held = refused || paid > 0 || (passUntil !== null && passUntil > at) || SKINS.some((s) => skinUntil(entries, s.id, at) !== null);
  return (
    <div ref={setBox} tabIndex={-1} role="group" aria-labelledby="withdraw-title" className="flex flex-col gap-3 rounded-xl border border-white/15 p-3 outline-none">
      <h3 id="withdraw-title" className="text-sm font-extrabold">
        {t("account_withdraw")}
      </h3>
      <p className="text-sm leading-snug text-white/80">{t("account_withdrawWhat")}</p>
      {held && (
        <>
          <p className="text-sm font-bold leading-snug text-gold-200">{t("account_withdrawHeld")}</p>
          <label className="flex min-h-11 items-center gap-2 text-sm leading-snug">
            <input type="checkbox" className="h-5 w-5 shrink-0" checked={giveUp} onChange={(e) => setGiveUp(e.target.checked)} />
            {t("account_withdrawGiveUp")}
          </label>
        </>
      )}
      <div className="flex gap-2">
        <button type="button" className="btn-ghost h-11 flex-1 px-3 py-0 text-sm" disabled={busy} onClick={() => (setOpen(false), setGiveUp(false), setMessage(""))}>
          {t("account_withdrawNo")}
        </button>
        <button
          type="button"
          className="h-11 flex-1 rounded-xl bg-red-800 px-3 text-sm font-bold text-white disabled:opacity-50"
          disabled={busy || (held && !giveUp)}
          onClick={async () => {
            setBusy(true);
            setMessage("");
            const r = await withdraw(giveUp);
            if (r.ok) return onDone();
            // Bought on another device since this ledger was read.
            if (r.error === "hasPaidCredits" || r.error === "hasPurchase") setRefused(true);
            else setMessage(errorText(r.error));
            setBusy(false);
          }}
        >
          {t("account_withdrawYes")}
        </button>
      </div>
      <p role="alert" className="text-sm font-bold text-gold-200 empty:hidden">
        {message}
      </p>
    </div>
  );
}

/** Logged in: who, and log out. */
function SignedIn({ email, onSignOut }: { email: string; onSignOut: () => void }) {
  const { t } = useI18n();
  const signOut = useCredits((s) => s.signOut);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="min-w-0 break-all text-sm font-bold">{t("account_signedIn").replace("{email}", email)}</p>
      <button
        type="button"
        className="btn-ghost h-11 px-3 py-0 text-sm"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          onSignOut();
          await signOut();
          setBusy(false);
        }}
      >
        {t("account_signOut")}
      </button>
    </div>
  );
}

/** Log in or sign up with email and password (ADR-0008). After either, this device's account is linked. */
function SignInForm({ first }: { first: "login" | "signup" }) {
  const { t } = useI18n();
  const link = useCredits((s) => s.link);
  const errorText = useCreditError();
  const [mode, setMode] = useState<"login" | "signup">(first);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const validEmail = EMAIL.test(email.trim()) && email.trim().length <= 254;
  const ready = validEmail && password.length >= MIN_PASSWORD && password.length <= 72 && (mode === "login" || agreed);

  const linked = async () => {
    const r = await link();
    setMessage(r.ok ? "" : errorText(r.error));
  };

  const submit = async () => {
    setBusy(true);
    setMessage("");
    try {
      const client = await auth();
      if (mode === "login") {
        const { error } = await client.signInWithPassword({ email: email.trim(), password });
        if (error) setMessage(t("account_error"));
        else {
          track("login");
          await linked();
        }
      } else {
        const { data, error } = await client.signUp({
          email: email.trim(),
          password,
          // The server links an account only for a user who agreed (it reads this from the token).
          options: { emailRedirectTo: returnUrl("/store/"), data: { agreed_at: new Date().toISOString() } },
        });
        if (error) setMessage(error.code === "weak_password" ? t("account_weakPassword") : t("creditError_generic"));
        else {
          track("signup");
          if (data.session) await linked();
          else setMessage(t("account_checkMail"));
        }
      }
    } catch {
      setMessage(t("creditError_generic"));
    }
    setBusy(false);
  };

  const forgot = async () => {
    if (!validEmail) return;
    setBusy(true);
    // Same answer whether or not the email has an account.
    await (await auth()).resetPasswordForEmail(email.trim(), { redirectTo: returnUrl("/account/reset/") }).catch(() => undefined);
    setMessage(t("account_resetSent"));
    setBusy(false);
  };

  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (ready && !busy) void submit();
      }}
    >
      <label className="flex flex-col gap-1 text-xs text-white/70">
        {t("account_email")}
        <input className={input} type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={254} required />
      </label>
      <label className="flex flex-col gap-1 text-xs text-white/70">
        {t("account_password")}
        <input
          className={input}
          type="password"
          autoComplete={mode === "login" ? "current-password" : "new-password"}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={MIN_PASSWORD}
          maxLength={72}
          required
        />
      </label>
      {mode === "signup" && (
        <label className="flex items-start gap-2 text-xs leading-snug text-white/80">
          <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
          <span>
            {t("account_agree")}{" "}
            <Link href="/terms/" className="font-bold text-gold-300 underline underline-offset-4">
              {t("storeTerms")}
            </Link>
          </span>
        </label>
      )}
      <button type="submit" className="btn-primary h-11 py-0 text-sm" disabled={!ready || busy}>
        {mode === "login" ? t("account_login") : t("account_signup")}
      </button>
      <div className="flex flex-wrap justify-between gap-2 text-sm">
        <button type="button" className="min-h-11 font-bold text-gold-300 underline underline-offset-4" onClick={() => (setMode(mode === "login" ? "signup" : "login"), setMessage(""))}>
          {mode === "login" ? t("account_toSignup") : t("account_toLogin")}
        </button>
        {mode === "login" && (
          <button type="button" className="min-h-11 text-white/70 underline underline-offset-4 disabled:opacity-50" disabled={!validEmail || busy} onClick={() => void forgot()}>
            {t("account_forgot")}
          </button>
        )}
      </div>
      {mode === "login" && <p className="text-xs leading-snug text-white/55">{t("account_otherDevice")}</p>}
      {message && (
        <p role="status" className="text-sm font-bold text-gold-200">
          {message}
        </p>
      )}
    </form>
  );
}

/** Signed in (a confirmation link brought the player back) but not linked yet: link only when they say so. */
function ConfirmLink({ email, onCancel }: { email: string; onCancel: () => void }) {
  const { t } = useI18n();
  const link = useCredits((s) => s.link);
  const errorText = useCreditError();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <div className="flex flex-col gap-2">
      <p className="break-all text-sm">{t("account_confirmLink").replace("{email}", email)}</p>
      <div className="flex gap-2">
        <button
          type="button"
          className="btn-primary h-11 flex-1 py-0 text-sm"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const r = await link();
            setMessage(r.ok ? "" : errorText(r.error));
            setBusy(false);
          }}
        >
          {t("account_link")}
        </button>
        <button type="button" className="btn-ghost h-11 px-3 py-0 text-sm" disabled={busy} onClick={onCancel}>
          {t("account_signOut")}
        </button>
      </div>
      {message && (
        <p role="status" className="text-sm font-bold text-gold-200">
          {message}
        </p>
      )}
    </div>
  );
}

/** The store's login section. */
export function Account({ notice }: { notice: string }) {
  const { t } = useI18n();
  const member = useCredits((s) => s.member);
  const ready = useCredits((s) => s.ready);
  const bonus = useSignupBonus();
  const [pending, setPending] = useState<string | null>(null);
  const [withdrawn, setWithdrawn] = useState(false);
  // Sent here by "sign up for credits" (/store/#signup): open on the sign-up and scroll to it (the section is not there on load).
  const [toSignup, setToSignup] = useState(false);
  useEffect(() => {
    if (window.location.hash !== "#signup") return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- one-time read of the address
    setToSignup(true);
    document.getElementById("account")?.scrollIntoView({ block: "start" });
  }, []);
  const signupFirst = toSignup || notice !== "";
  useEffect(() => {
    if (!authEnabled() || !remoteMode() || member || !ready) return;
    let here = true;
    // A session without a link (e.g. back from a confirmation email): ask before linking this device.
    void auth()
      .then((c) => c.getSession())
      .then(({ data }) => {
        if (here) setPending(data.session?.user.email ?? null);
      });
    return () => {
      here = false;
    };
  }, [member, ready]);
  // Login only links accounts on the credits server; without one there is nothing to log in to.
  if (!authEnabled() || !remoteMode()) return null;
  return (
    <section id="account" className="panel flex scroll-mt-20 flex-col gap-3 p-4" aria-labelledby="account-title">
      <h2 id="account-title" className="text-lg font-extrabold">
        {t("account_title")}
      </h2>
      {notice && !member && (
        <p role="alert" className="rounded-xl bg-gold-400/15 px-3 py-2 text-sm font-bold text-gold-100">
          {notice}
        </p>
      )}
      {withdrawn && !member && (
        <p role="status" className="text-sm font-bold text-gold-200">
          {t("account_withdrawn")}
        </p>
      )}
      {member ? (
        <>
          <SignedIn email={member.email} onSignOut={() => setWithdrawn(false)} />
          <Withdraw onDone={() => setWithdrawn(true)} />
        </>
      ) : pending ? (
        <ConfirmLink
          email={pending}
          onCancel={() => {
            void auth().then((c) => c.signOut());
            setPending(null);
          }}
        />
      ) : (
        <>
          {bonus && <p className="text-sm font-extrabold text-gold-200">🎁 {t("signupBonus").replace("{n}", String(EARN.welcome))}</p>}
          {!notice && <p className="text-sm leading-snug text-white/75">{t("account_intro")}</p>}
          {/* Sent here by a buy button: most are new, so start with the sign-up. */}
          <SignInForm key={signupFirst ? "signup" : "login"} first={signupFirst ? "signup" : "login"} />
        </>
      )}
    </section>
  );
}
