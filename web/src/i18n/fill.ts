/** Fills "{name}" placeholders in a message; a placeholder with no value becomes empty. */
export const fill = (s: string, vars: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? String(vars[k]) : ""));
