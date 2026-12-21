"use client";

import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/useI18n";
import { track } from "@/lib/analytics";
import { dismissInstall, INSTALL_KEY, installDue, installKind, parseInstallState, type InstallKind, type InstallState } from "@/lib/pwa/install";
import { isStandalone, promptInstall, useInstallPrompt, useJustInstalled } from "@/lib/pwa/prompt";

/** Home card: add the app to the home screen, after a few games (lib/pwa/install.ts decides when). */
export function InstallCard({ plays }: { plays: number }) {
  const { t } = useI18n();
  const prompt = useInstallPrompt();
  const justInstalled = useJustInstalled();
  // Read after mount: the static page has no browser, saved state or display mode.
  const [env, setEnv] = useState<{ kind: InstallKind | null; standalone: boolean; state: InstallState } | null>(null);
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- browser-only facts, read once after hydration
    setEnv({
      kind: installKind(navigator.userAgent, prompt !== null, navigator.maxTouchPoints),
      standalone: isStandalone(),
      state: parseInstallState(localStorage.getItem(INSTALL_KEY)),
    });
  }, [prompt]);
  const due = !!env && !hidden && !justInstalled && installDue({ ...env, plays, now: new Date() });
  useEffect(() => {
    if (due && env?.kind) track("install-shown", env.kind);
  }, [due, env?.kind]);
  if (!due || !env?.kind) return null;

  const later = () => {
    localStorage.setItem(INSTALL_KEY, JSON.stringify(dismissInstall(env.state, new Date())));
    track("install-later");
    setHidden(true);
  };
  const install = async () => {
    if (await promptInstall()) {
      track("install-accept");
      setHidden(true);
    }
  };

  return (
    <section role="note" aria-label={t("installTitle")} className="-mb-2 flex animate-fade-up items-start gap-3 rounded-2xl border border-white/15 bg-white/[0.06] px-3 py-3">
      <span aria-hidden className="text-2xl leading-none">
        📲
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5 break-keep">
        <p className="text-sm font-extrabold leading-snug">{t("installTitle")}</p>
        <p className="text-xs leading-snug text-white/75">{t(env.kind === "ios" ? "installIos" : "installBody")}</p>
        <div className="mt-0.5 flex gap-2">
          {env.kind === "prompt" && (
            <button type="button" className="h-9 rounded-full bg-gradient-to-b from-gold-300 to-gold-500 px-4 text-sm font-extrabold text-felt-950" onClick={() => void install()}>
              {t("installAdd")}
            </button>
          )}
          <button type="button" className="h-9 rounded-full border border-white/15 px-4 text-sm font-bold text-white/80" onClick={later}>
            {t("installLater")}
          </button>
        </div>
      </div>
    </section>
  );
}
