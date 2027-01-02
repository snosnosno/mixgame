"use client";

import { useEffect } from "react";

/**
 * A hardware keyboard in the drills that are answered by tapping (the keypad ones have NumPad's keys):
 * a digit presses what is marked data-key with it, a seat number or a choice, and Enter what is marked
 * data-enter. What cannot be pressed just now is left alone.
 */
export function useNumberKeys() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || document.querySelector("dialog[open]")) return;
      const digit = /^\d$/.test(e.key);
      if (!digit && e.key !== "Enter") return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      // Enter presses the control in focus by itself. A digit means nothing to a button.
      if (target?.closest(digit ? "input, select, textarea" : "button, a, input, select, textarea")) return;
      const button = document.querySelector<HTMLButtonElement>(digit ? `button[data-key="${e.key}"]` : "button[data-enter]");
      if (!button || button.disabled || button.closest("[inert]")) return;
      e.preventDefault();
      // A seat tapped before keeps the focus: Enter would tap it again instead of confirming.
      if (target?.closest("button, a")) target.blur();
      button.click();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}
