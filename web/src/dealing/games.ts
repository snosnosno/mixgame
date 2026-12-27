/** The games that can be dealt on the 3D table. */
export const DEALT = ["nlhe"] as const;
export type Dealt = (typeof DEALT)[number];

export const isDealt = (id: string | null): id is Dealt => DEALT.some((d) => d === id);
